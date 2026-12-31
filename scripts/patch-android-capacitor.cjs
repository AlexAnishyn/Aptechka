const fs = require('fs');
const path = require('path');

// 1. Patch AndroidManifest.xml with required permissions + Android 11+ TTS_SERVICE query
const manifestPath = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let xml = fs.readFileSync(manifestPath, 'utf8');

const perms = [
  'android.permission.INTERNET',
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.VIBRATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.WAKE_LOCK',
  'android.permission.RECEIVE_BOOT_COMPLETED',
];

for (const perm of perms) {
  if (!xml.includes(perm)) {
    xml = xml.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`);
  }
}

if (!xml.includes('android.intent.action.TTS_SERVICE')) {
  xml = xml.replace(
    '</manifest>',
    '    <queries>\n' +
      '        <intent>\n' +
      '            <action android:name="android.intent.action.TTS_SERVICE" />\n' +
      '        </intent>\n' +
      '    </queries>\n' +
      '</manifest>',
  );
}

fs.writeFileSync(manifestPath, xml, 'utf8');
console.log(`Patched ${manifestPath}`);

// 2. Patch MainActivity.java with WebView audio autoplay + native Russian AndroidTTS JavascriptInterface
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(path.join('android', 'app', 'src', 'main', 'java'));
if (mainActivityPath) {
  const orig = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = orig.match(/package\s+([^;]+);/);
  const pkgName = pkgMatch ? pkgMatch[1].trim() : 'ru.aptechka.app';

  const patchedMainActivity = `package ${pkgName};

import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingText = null;
    private float pendingRate = 1.0f;
    private float pendingPitch = 1.0f;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = tts.setLanguage(Locale.forLanguageTag("ru-RU"));
                if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                    tts.setLanguage(Locale.getDefault());
                }
                tts.setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                );
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {}

                    @Override
                    public void onDone(String utteranceId) {
                        notifyTtsDone();
                    }

                    @Override
                    public void onError(String utteranceId) {
                        notifyTtsDone();
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        notifyTtsDone();
                    }
                });
                ttsReady = true;
                if (pendingText != null) {
                    String textToSpeak = pendingText;
                    pendingText = null;
                    speakInternal(textToSpeak, pendingRate, pendingPitch);
                }
            }
        });

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new AndroidTtsBridge(), "AndroidTTS");
        }
    }

    private void speakInternal(String text, float rate, float pitch) {
        if (tts == null || text == null || text.trim().isEmpty()) {
            notifyTtsDone();
            return;
        }
        tts.setSpeechRate(Math.max(0.6f, Math.min(1.5f, rate)));
        tts.setPitch(Math.max(0.6f, Math.min(1.5f, pitch)));
        Bundle params = new Bundle();
        params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "aptechka-" + System.currentTimeMillis());
    }

    private void notifyTtsDone() {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "if (window.__aptechkaTtsDone) { window.__aptechkaTtsDone(); }",
                    null
                );
            }
        });
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        super.onDestroy();
    }

    private class AndroidTtsBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return tts != null;
        }

        @JavascriptInterface
        public void speak(String text, float rate, float pitch) {
            runOnUiThread(() -> {
                if (tts == null) {
                    notifyTtsDone();
                    return;
                }
                if (!ttsReady) {
                    pendingText = text;
                    pendingRate = rate;
                    pendingPitch = pitch;
                    return;
                }
                speakInternal(text, rate, pitch);
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                pendingText = null;
                if (tts != null) {
                    tts.stop();
                }
            });
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, patchedMainActivity, 'utf8');
  console.log(`Patched ${mainActivityPath} with native AndroidTTS & WebView audio support`);
}

// 3. Patch android/app/build.gradle for monotonic versionCode + deterministic signing
const gradlePath = path.join('android', 'app', 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');
const runNum = Math.max(1, Number(process.env.GITHUB_RUN_NUMBER || '1'));
const versionCode = 100 + runNum;
const versionName = `1.0.${runNum}`;

gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

const storePass = (process.env.KEYSTORE_PASS || 'android').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const keyAlias = (process.env.KEY_ALIAS || 'androiddebugkey').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const keyPass = (process.env.KEY_PASS || 'android').replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const signingBlock =
  '    signingConfigs {\n' +
  '        debug {\n' +
  '            storeFile file("aptechka-debug.keystore")\n' +
  `            storePassword "${storePass}"\n` +
  `            keyAlias "${keyAlias}"\n` +
  `            keyPassword "${keyPass}"\n` +
  '        }\n' +
  '    }\n';

if (!gradle.includes('signingConfigs {')) {
  gradle = gradle.replace(
    'buildTypes {',
    `${signingBlock}    buildTypes {\n        debug {\n            signingConfig signingConfigs.debug\n        }`,
  );
}

fs.writeFileSync(gradlePath, gradle, 'utf8');
console.log(`Configured Android build: versionCode=${versionCode}, versionName=${versionName}`);
