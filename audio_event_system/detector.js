const fs = require('fs');
const path = require('path');
const wav = require('wav-decoder');
const loggerModule = require('./logger');
const classifier = require('./classifier');
const portAudio = require('naudiodon');
const { Transform } = require('stream');

async function readWavFloat32(filePath) {
  const buffer = fs.readFileSync(filePath);
  const decoded = await wav.decode(buffer);
  let channelData = decoded.channelData;
  // mixdown to mono
  let mono;
  if (channelData.length === 1) mono = channelData[0]; else {
    const len = channelData[0].length;
    mono = new Float32Array(len);
    for (let c = 0; c < channelData.length; c++) {
      const ch = channelData[c];
      for (let i = 0; i < len; i++) mono[i] = (mono[i] || 0) + ch[i] / channelData.length;
    }
  }
  return { data: mono, sampleRate: decoded.sampleRate };
}

async function processFile(filePath, opts = {}) {
  const { threshold = 0.01, minDuration = 0.1, outDir = 'events', modelDir = path.join(__dirname, 'model_dir') } = opts;
  const { data, sampleRate } = await readWavFloat32(filePath);
  const duration = data.length / sampleRate;
  // compute RMS
  let sumSq = 0;
  for (let i = 0; i < data.length; i++) sumSq += data[i] * data[i];
  const rms = Math.sqrt(sumSq / data.length);
  if (rms >= threshold && duration >= minDuration) {
    const labelRes = await classifier.classifyAudio(data, sampleRate, modelDir);
    const log = new loggerModule();
    const entry = log.log(labelRes.label, labelRes.confidence, duration, filePath, { rms });
    console.log('Logged event:', entry.label, entry.file);
    return entry;
  } else {
    console.log('Skipped (low energy):', filePath);
    return null;
  }
}

async function processDirectory(dirPath, opts = {}) {
  const files = [];
  for (const root of [dirPath]) {
    const items = fs.readdirSync(root);
    for (const it of items) {
      const full = path.join(root, it);
      const stat = fs.statSync(full);
      if (stat.isFile() && /\.(wav|flac|mp3)$/i.test(it)) files.push(full);
    }
  }
  for (const f of files) await processFile(f, opts);
}

async function startLiveDetection(opts = {}) {
  const { threshold = 0.01, minDuration = 0.1, outDir = 'events', modelDir = path.join(__dirname, 'model_dir') } = opts;
  
  // List available audio devices
  console.log('Available audio input devices:');
  console.log(portAudio.getDevices());

  // Create an input stream
  const ai = new portAudio.AudioIO({
    inOptions: {
      channelCount: 1,
      sampleFormat: portAudio.SampleFormat16Bit,
      sampleRate: 22050,
      deviceId: -1, // default device
      closeOnError: true
    }
  });

  // Create a transform stream for audio analysis
  let isEventActive = false;
  let eventStartTime = 0;
  let buffer = [];
  const SAMPLES_PER_FRAME = 2048;

  const analyzer = new Transform({
    transform(chunk, encoding, callback) {
      // Convert Buffer to Float32Array
      const samples = new Int16Array(chunk.buffer);
      const floats = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        floats[i] = samples[i] / 32768.0; // Convert to -1.0 to 1.0 range
      }

      // Compute RMS volume
      let sum = 0;
      for (let i = 0; i < floats.length; i++) {
        sum += floats[i] * floats[i];
      }
      const rms = Math.sqrt(sum / floats.length);

      const now = Date.now();
      if (rms > threshold && !isEventActive) {
        // Event start
        isEventActive = true;
        eventStartTime = now;
        console.log('Event detected - Started recording');
        buffer = [chunk];
      } else if (isEventActive) {
        buffer.push(chunk);
        
        if (rms <= threshold) {
          // Event end
          const duration = (now - eventStartTime) / 1000;
          if (duration >= minDuration) {
            console.log(`Event detected - Duration: ${duration.toFixed(2)}s`);
            
            // Save the audio event
            const eventBuffer = Buffer.concat(buffer);
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const outFile = path.join(outDir, `event_${timestamp}.raw`);
            fs.writeFileSync(outFile, eventBuffer);
            console.log(`Saved event to ${outFile}`);
          }
          isEventActive = false;
          buffer = [];
        }
      }

      callback(null, chunk);
    }
  });

  // Start audio capture
  console.log('Starting live audio detection...');
  console.log('Press Ctrl+C to stop');

  ai.pipe(analyzer);
  ai.start();

  return ai;
}

module.exports = { processFile, processDirectory, startLiveDetection };

if (require.main === module) {
  (async () => {
    const dir = process.argv[2] || './data';
    await processDirectory(dir);
  })();
}
