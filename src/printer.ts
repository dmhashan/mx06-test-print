import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, Device, State, Subscription } from 'react-native-ble-plx';
import { base64ToBytes, bytesToBase64 } from './bitmap';
import { Bitmap, buildPrintJob, Darkness, parseFlow } from './protocol';

const TX = '0000ae01-0000-1000-8000-00805f9b34fb'; // phone -> printer
const RX = '0000ae02-0000-1000-8000-00805f9b34fb'; // printer -> phone
const PRINTER_NAME = 'MX06';

const SCAN_TIMEOUT = 12_000;
const PAUSE_TIMEOUT = 20_000;
const MAX_CHUNK = 180;
const CHUNK_DELAY = 25; // raise this if prints have gaps or garbage

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function askPermissions() {
  if (Platform.OS !== 'android') return;
  const P = PermissionsAndroid.PERMISSIONS;
  const wanted =
    Number(Platform.Version) >= 31
      ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT]
      : [P.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  if (wanted.some((p) => result[p] !== PermissionsAndroid.RESULTS.GRANTED)) {
    throw new Error('Bluetooth permission was not allowed. Turn it on in Settings.');
  }
}

export class Mx06Printer {
  private ble = new BleManager();
  private device: Device | null = null;
  private service = '';
  private paused = false;
  private subs: Subscription[] = [];

  async connect(onDisconnect: () => void): Promise<string> {
    await askPermissions();
    await this.waitForBluetooth();
    const found = await this.scan();
    try {
      let device = await found.connect({ timeout: 10_000 });
      if (Platform.OS === 'android') {
        // iOS agrees the packet size by itself.
        device = await device.requestMTU(247).catch(() => device);
      }
      await device.discoverAllServicesAndCharacteristics();
      this.service = await this.findService(device);
      this.paused = false;
      this.subs = [
        device.monitorCharacteristicForService(this.service, RX, (error, c) => {
          if (error || !c?.value) return;
          const flow = parseFlow(base64ToBytes(c.value));
          if (flow) this.paused = flow === 'pause';
        }),
        device.onDisconnected(() => {
          this.reset();
          onDisconnect();
        }),
      ];
      this.device = device;
      return device.name ?? PRINTER_NAME;
    } catch (e) {
      this.reset();
      await this.ble.cancelDeviceConnection(found.id).catch(() => {});
      throw e;
    }
  }

  async disconnect() {
    await this.device?.cancelConnection().catch(() => {});
  }

  async print(bitmap: Bitmap, darkness: Darkness, onProgress: (part: number) => void) {
    if (!this.device) throw new Error('Connect the printer first.');
    const job = buildPrintJob(bitmap, darkness);
    const size = Math.max(20, Math.min(MAX_CHUNK, (this.device.mtu || 23) - 3));
    this.paused = false;

    for (let i = 0; i < job.length; i += size) {
      await this.waitWhilePaused();
      if (!this.device) throw new Error('The printer disconnected while printing.');
      await this.device.writeCharacteristicWithoutResponseForService(
        this.service,
        TX,
        bytesToBase64(job.subarray(i, i + size)),
      );
      onProgress(Math.min(1, (i + size) / job.length));
      await sleep(CHUNK_DELAY);
    }
  }

  private reset() {
    const subs = this.subs;
    this.subs = [];
    this.device = null;
    subs.forEach((s) => s.remove());
  }

  private async waitWhilePaused() {
    const start = Date.now();
    while (this.paused && this.device) {
      if (Date.now() - start > PAUSE_TIMEOUT) {
        throw new Error('The printer stopped responding. Check the paper, lid and battery.');
      }
      await sleep(50);
    }
  }

  private async waitForBluetooth() {
    for (let i = 0; i < 20; i++) {
      const state = await this.ble.state();
      if (state === State.PoweredOn) return;
      if (state === State.Unauthorized) {
        throw new Error('Bluetooth is not allowed for this app. Turn it on in Settings.');
      }
      if (state === State.Unsupported) {
        throw new Error('No Bluetooth here. Use a real phone, not a simulator.');
      }
      await sleep(250);
    }
    throw new Error('Turn on Bluetooth and try again.');
  }

  private scan(): Promise<Device> {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (act: () => void) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        void this.ble.stopDeviceScan();
        act();
      };
      const timer = setTimeout(
        () =>
          finish(() =>
            reject(
              new Error('MX06 not found. Turn it on and fully close the original printer app.'),
            ),
          ),
        SCAN_TIMEOUT,
      );
      void this.ble.startDeviceScan(null, null, (error, device) => {
        if (error) return finish(() => reject(error));
        const name = device?.localName ?? device?.name;
        if (device && name?.startsWith(PRINTER_NAME)) finish(() => resolve(device));
      });
    });
  }

  private async findService(device: Device): Promise<string> {
    for (const s of await device.services()) {
      const ids = (await s.characteristics()).map((c) => c.uuid.toLowerCase());
      if (ids.includes(TX) && ids.includes(RX)) return s.uuid;
    }
    throw new Error('This printer does not have the expected print channel (AE01).');
  }
}

export const printer = new Mx06Printer();
