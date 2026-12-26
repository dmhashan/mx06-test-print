import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { pngBase64ToBitmap, testPattern } from './src/bitmap';
import { printer } from './src/printer';
import type { Bitmap, Darkness } from './src/protocol';

type Status = 'disconnected' | 'connecting' | 'connected' | 'printing';
const LEVELS: Darkness[] = ['light', 'normal', 'dark'];

export default function App() {
  const paper = useRef<ComponentRef<typeof View>>(null);
  const [status, setStatus] = useState<Status>('disconnected');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [darkness, setDarkness] = useState<Darkness>('normal');
  const [text, setText] = useState('Hello from my own app!\nආයුබෝවන්\nவணக்கம்');
  const [printedAt, setPrintedAt] = useState(() => new Date());

  const connected = status === 'connected';
  const busy = status === 'connecting' || status === 'printing';

  async function toggleConnection() {
    setError('');
    if (connected) return printer.disconnect();
    setStatus('connecting');
    try {
      await printer.connect(() => setStatus('disconnected'));
      setStatus('connected');
    } catch (e) {
      setStatus('disconnected');
      setError(message(e));
    }
  }

  async function print(makeBitmap: () => Promise<Bitmap> | Bitmap) {
    setError('');
    setProgress(0);
    setStatus('printing');
    try {
      await printer.print(await makeBitmap(), darkness, setProgress);
    } catch (e) {
      setError(message(e));
    } finally {
      // Stay "disconnected" if the printer dropped out during the print.
      setStatus((s) => (s === 'printing' ? 'connected' : s));
    }
  }

  async function captureReceipt() {
    setPrintedAt(new Date());
    await new Promise((r) => setTimeout(r, 100)); // let the new time appear
    return pngBase64ToBitmap(await captureRef(paper, { format: 'png', result: 'base64' }));
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>MX06 test print</Text>

          <View style={styles.row}>
            <View style={[styles.dot, (connected || status === 'printing') && styles.dotOn]} />
            <Text style={styles.status}>
              {status === 'printing' ? `Printing ${Math.round(progress * 100)}%` : LABEL[status]}
            </Text>
            <Button
              label={connected || status === 'printing' ? 'Disconnect' : 'Connect'}
              onPress={toggleConnection}
              disabled={busy}
              secondary={connected || status === 'printing'}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={styles.label}>Text to print</Text>
          <TextInput style={styles.input} value={text} onChangeText={setText} multiline />

          <Text style={styles.label}>Darkness</Text>
          <View style={styles.row}>
            {LEVELS.map((l) => (
              <Pressable
                key={l}
                onPress={() => setDarkness(l)}
                accessibilityRole="radio"
                accessibilityState={{ checked: darkness === l }}
                style={[styles.level, darkness === l && styles.levelOn]}
              >
                <Text style={darkness === l ? styles.levelTextOn : styles.levelText}>{l}</Text>
              </Pressable>
            ))}
          </View>

          <Button label="Print receipt" onPress={() => print(captureReceipt)} disabled={!connected} />
          <Button
            label="Print test pattern"
            onPress={() => print(testPattern)}
            disabled={!connected}
            secondary
          />

          <Text style={styles.label}>Preview</Text>
          {/* This view is photographed and printed. Use pure black on white. */}
          <View ref={paper} collapsable={false} style={styles.paper}>
            <Text style={styles.shop}>TEST PRINT</Text>
            <Text style={styles.center}>{printedAt.toLocaleString()}</Text>
            <View style={styles.rule} />
            <Text style={styles.body}>{text}</Text>
            <View style={styles.rule} />
            <Line left="Sample item x 2" right="500.00" />
            <Line left="Another item x 1" right="750.00" />
            <View style={styles.rule} />
            <Line left="TOTAL" right="Rs. 1,250.00" bold />
          </View>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const LABEL = { disconnected: 'Not connected', connecting: 'Connecting…', connected: 'Connected' };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Line({ left, right, bold }: { left: string; right: string; bold?: boolean }) {
  const style = [styles.body, bold && styles.bold];
  return (
    <View style={styles.line}>
      <Text style={[style, styles.lineLeft]}>{left}</Text>
      <Text style={style}>{right}</Text>
    </View>
  );
}

function Button(p: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={p.onPress}
      disabled={p.disabled}
      style={({ pressed }) => [
        styles.button,
        p.secondary && styles.buttonSecondary,
        (pressed || p.disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, p.secondary && styles.buttonTextSecondary]}>{p.label}</Text>
    </Pressable>
  );
}

const INK = '#17201c';
const GREEN = '#0b6b4b';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#eceeea' },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: INK },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#9aa39e' },
  dotOn: { backgroundColor: GREEN },
  status: { flex: 1, fontSize: 16, color: INK },
  error: { color: '#a3221b', fontSize: 15, lineHeight: 21 },
  label: { fontSize: 14, fontWeight: '600', color: '#4c5852', marginTop: 8 },
  input: {
    backgroundColor: '#fff', color: INK, borderRadius: 10, padding: 12, fontSize: 16,
    minHeight: 90, textAlignVertical: 'top', borderWidth: 1, borderColor: '#cdd3cf',
  },
  level: {
    flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: '#cdd3cf',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff',
  },
  levelOn: { backgroundColor: INK, borderColor: INK },
  levelText: { color: INK, fontSize: 15 },
  levelTextOn: { color: '#fff', fontSize: 15, fontWeight: '600' },
  button: {
    backgroundColor: GREEN, minHeight: 48, borderRadius: 10, paddingHorizontal: 18,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: GREEN,
  },
  buttonSecondary: { backgroundColor: 'transparent' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonTextSecondary: { color: GREEN },
  dim: { opacity: 0.45 },

  // Fixed width: it is scaled to the paper's 384 dots.
  paper: { width: 288, alignSelf: 'center', backgroundColor: '#fff', padding: 8, gap: 6 },
  shop: { color: '#000', fontSize: 26, fontWeight: '800', textAlign: 'center' },
  center: { color: '#000', fontSize: 15, textAlign: 'center' },
  body: { color: '#000', fontSize: 17, fontWeight: '500' },
  bold: { fontSize: 20, fontWeight: '800' },
  rule: { height: 2, backgroundColor: '#000', marginVertical: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  lineLeft: { flex: 1 },
});
