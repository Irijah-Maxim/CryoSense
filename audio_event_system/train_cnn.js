#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const wav = require('wav-decoder');
const { buildModel } = require('./model_cnn');
const { program } = require('commander');

program.requiredOption('--list <file>');
program.option('--out <dir>', 'model output directory', 'model_dir');
program.option('--sr <number>', 'sample rate', 22050);
program.option('--duration <number>', 'clip duration in seconds', 2.0);
program.option('--batch-size <n>', 'batch size', 8);
program.option('--epochs <n>', 'epochs', 20);
program.parse(process.argv);
const opts = program.opts();

function readManifest(listPath) {
  if (!fs.existsSync(listPath)) {
    console.error(`Manifest file not found: ${listPath}`);
    console.error('Please run dataset_prep.js first to generate the manifest files.');
    process.exit(1);
  }
  
  const lines = fs.readFileSync(listPath, 'utf8').split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) {
    console.error('No data found in manifest file.');
    console.error('Please ensure your dataset directories contain .wav files.');
    process.exit(1);
  }
  
  return lines.map(l => {
    const [fp, label] = l.split(',');
    if (!fp || !label) {
      console.error('Invalid line in manifest:', l);
      console.error('Each line should be in format: filepath,label');
      process.exit(1);
    }
    return { fp: fp.trim(), label: label.trim() };
  });
}

async function loadWavAsFloat(fp, sr, duration) {
  const buf = fs.readFileSync(fp);
  const dec = await wav.decode(buf);
  let data = dec.channelData[0];
  // mix channels if needed
  if (dec.channelData.length > 1) {
    const len = dec.channelData[0].length;
    data = new Float32Array(len);
    for (let c = 0; c < dec.channelData.length; c++) {
      const ch = dec.channelData[c];
      for (let i = 0; i < len; i++) data[i] = (data[i] || 0) + ch[i] / dec.channelData.length;
    }
  }
  // resample if needed: simple nearest-neighbor
  if (dec.sampleRate !== sr) {
    const newLen = Math.floor(data.length * sr / dec.sampleRate);
    const res = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) res[i] = data[Math.floor(i * data.length / newLen)];
    data = res;
  }
  const needed = Math.floor(sr * duration);
  if (data.length < needed) {
    const out = new Float32Array(needed);
    out.set(data, 0);
    // pad zeros
    data = out;
  } else if (data.length > needed) {
    data = data.slice(0, needed);
  }
  return { data, sr };
}

function buildDataset(entries, sr, duration) {
  const X = [];
  const y = [];
  for (const e of entries) {
    if (!fs.existsSync(e.fp)) {
      console.warn('Missing file:', e.fp);
      continue;
    }
    const { data } = fs.existsSync(e.fp) ? null : { data: null };
    X.push(e.fp); // placeholder; we'll load on the fly to avoid huge mem
    y.push(e.label);
  }
  return { X: entries.map(e => e.fp), y };
}

async function makeTensorFromFiles(filePaths, sr, duration) {
  const mats = [];
  for (const fp of filePaths) {
    const { data } = await loadWavAsFloat(fp, sr, duration);
    // tensor
    const t = tf.tensor1d(data);
    // Create spectrogram by reshaping and normalizing the audio data
    const windowSize = 256;
    const hopSize = 128;
    const nWindows = Math.floor((data.length - windowSize) / hopSize) + 1;
    const spec = new Float32Array(128 * 128);
    
    // Simple windowing and amplitude calculation
    for (let i = 0; i < Math.min(nWindows, 128); i++) {
      for (let j = 0; j < Math.min(windowSize, 128); j++) {
        const idx = i * hopSize + j;
        if (idx < data.length) {
          // Apply Hanning window and get magnitude
          const val = data[idx] * (0.5 - 0.5 * Math.cos(2 * Math.PI * j / windowSize));
          spec[i * 128 + j] = Math.abs(val);
        }
      }
    }
    
    // Create tensor and normalize
    const specTensor = tf.tensor(spec, [128, 128, 1]);
    const normalized = tf.div(specTensor, tf.add(tf.max(specTensor), 1e-6));
    mats.push(normalized);
    tf.dispose([t, specTensor]);
  }
  const X = tf.stack(mats);
  return X;
}

(async () => {
  const entries = readManifest(opts.list);
  if (entries.length === 0) {
    console.error('No entries in manifest');
    process.exit(1);
  }
  // build label encoder
  const labels = [...new Set(entries.map(e => e.label))];
  const labelIndex = {};
  labels.forEach((l, i) => labelIndex[l] = i);

  // create model
  const sampleInput = await loadWavAsFloat(entries[0].fp, opts.sr, opts.duration);
  // compute one example to get shape
  const exampleSpec = await makeTensorFromFiles([entries[0].fp], opts.sr, opts.duration);
  const inputShape = exampleSpec.shape.slice(1); // [H,W,1]
  exampleSpec.dispose();

  const model = buildModel(inputShape, labels.length);
  console.log(model.summary());

  // load all data in memory (may be large) - for demo/small dataset OK
  const X = await makeTensorFromFiles(entries.map(e => e.fp), opts.sr, opts.duration);
  const ys = entries.map(e => labelIndex[e.label]);
  // Convert labels to tensors
  const yTensor = tf.tensor(ys, undefined, 'int32');
  const yCat = tf.oneHot(yTensor, labels.length);
  yTensor.dispose();

  // shuffle and split
  const n = X.shape[0];
  const indices = Array.from({length: n}, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  
  const split = Math.floor(0.8 * n);
  const trainIdx = tf.tensor1d(indices.slice(0, split), 'int32');
  const valIdx = tf.tensor1d(indices.slice(split), 'int32');
  
  const Xtrain = tf.gather(X, trainIdx);
  const Xval = tf.gather(X, valIdx);
  const ytrain = tf.gather(yCat, trainIdx);
  const yval = tf.gather(yCat, valIdx);
  
  trainIdx.dispose();
  valIdx.dispose();

  // Enable memory management during training
  const batchSize = Number(opts.batchSize);
  const epochs = Number(opts.epochs);
  
  await model.fit(Xtrain, ytrain, {
    batchSize: batchSize,
    epochs: epochs,
    validationData: [Xval, yval],
    callbacks: {
      onBatchEnd: async () => {
        // Clean up GPU memory after each batch
        await tf.nextFrame();
      },
      onEpochEnd: async (epoch, logs) => {
        console.log(`Epoch ${epoch + 1}/${epochs} - loss: ${logs.loss.toFixed(4)} - acc: ${logs.acc.toFixed(4)} - val_loss: ${logs.val_loss.toFixed(4)} - val_acc: ${logs.val_acc.toFixed(4)}`);
        // Force garbage collection between epochs
        tf.dispose(logs);
        await tf.nextFrame();
      }
    }
  });

  // save model and label encoder
  const out = path.resolve(opts.out);
  if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true });
  await model.save('file://' + out);
  fs.writeFileSync(path.join(out, 'label_encoder.json'), JSON.stringify(labels), 'utf8');

  console.log('Training done; model saved to', out);

  // dispose
  X.dispose();
  yCat.dispose();
  Xtrain.dispose();
  Xval.dispose();
  ytrain.dispose();
  yval.dispose();
  model.dispose();
  tf.disposeVariables();
})();
