const fs = require('fs');
const path = require('path');
let model = null;
let labelEncoder = null;

// Define our specific categories
const CATEGORIES = [
  'hunger',
  'burping',
  'belly_pain',
  'discomfort',
  'tiredness'
];

async function tryLoadModel(modelDir = path.join(__dirname, 'model_dir')) {
  if (model) return model;
  try {
    const tf = require('@tensorflow/tfjs');
    if (!fs.existsSync(modelDir)) return null;
    model = await tf.loadLayersModel('file://' + path.join(modelDir, 'model.json'));
    // label encoder json
    const encPath = path.join(modelDir, 'label_encoder.json');
    if (fs.existsSync(encPath)) {
      labelEncoder = JSON.parse(fs.readFileSync(encPath, 'utf8'));
    }
    console.log('Loaded TFJS model from', modelDir);
    return model;
  } catch (e) {
    console.warn('TFJS model load failed or tfjs-node not installed:', e.message || e);
    model = null;
    return null;
  }
}

function heuristicClassify(float32Array) {
  // simple energy-based heuristic
  let sumSq = 0;
  for (let i = 0; i < float32Array.length; i++) sumSq += float32Array[i] * float32Array[i];
  const rms = Math.sqrt(sumSq / float32Array.length);
  if (rms < 0.0008) return { label: 'silence', confidence: 0.9 };
  if (rms > 0.02) return { label: 'cry', confidence: 0.7 };
  if (rms > 0.01) return { label: 'possible_cry', confidence: 0.5 };
  return { label: 'unknown', confidence: 0.3 };
}

async function classifyAudio(float32Array, sr, modelDir) {
  // try model first
  const tf = require('@tensorflow/tfjs-node');
  await tryLoadModel(modelDir);
  if (model && labelEncoder) {
    try {
      // simple spectrogram: frame via tf.signal.stft if available
      const input = tf.tensor1d(float32Array);
      // parameters: frameLen=512, hop=256
      if (tf.signal && typeof tf.signal.stft === 'function') {
        const stft = tf.signal.stft(input, 512, 256, 512, 'hann');
        const mag = stft.abs();
        const log = mag.add(1e-6).log();
        // resize to 128x128
        let spec = log.transpose(); // [freq, time]
        spec = spec.expandDims(-1);
        spec = tf.image.resizeBilinear(spec, [128, 128]);
        spec = spec.expandDims(0); // batch
        const preds = model.predict(spec);
        const arr = await preds.array();
        const best = arr[0];
        let idx = 0;
        for (let i = 1; i < best.length; i++) if (best[i] > best[idx]) idx = i;
        const label = labelEncoder[idx] || String(idx);
        const confidence = best[idx];
        tf.dispose([input, stft, mag, log, spec, preds]);
        return { label, confidence };
      } else {
        // fallback: heuristic
        return heuristicClassify(float32Array);
      }
    } catch (e) {
      console.warn('Model inference failed, falling back to heuristic:', e.message || e);
      return heuristicClassify(float32Array);
    }
  } else {
    return heuristicClassify(float32Array);
  }
}

module.exports = { classifyAudio, tryLoadModel };
