#!/usr/bin/env node
const { program } = require('commander');
const detector = require('./detector');

program.option('--mode <mode>', 'live or directory', 'directory');
program.option('--dir <dir>', 'directory to process');
program.option('--out <outdir>', 'output events directory', 'events');
program.option('--threshold <n>', 'energy threshold', parseFloat, 0.01);
program.option('--min-duration <n>', 'min duration seconds', parseFloat, 0.1);
program.option('--model-dir <dir>', 'model directory', 'model_dir');
program.parse(process.argv);

(async () => {
  const opts = program.opts();
  if (opts.mode === 'directory') {
    if (!opts.dir) {
      console.error('Please specify --dir');
      process.exit(1);
    }
    await detector.processDirectory(opts.dir, { threshold: opts.threshold, minDuration: opts.minDuration, outDir: opts.out, modelDir: opts.modelDir });
  } else if (opts.mode === 'live') {
    console.log('Starting live audio detection...');
    const audioStream = await detector.startLiveDetection({ 
      threshold: opts.threshold, 
      minDuration: opts.minDuration, 
      outDir: opts.out, 
      modelDir: opts.modelDir 
    });

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.log('Stopping audio detection...');
      audioStream.destroy();
      process.exit(0);
    });
  } else {
    console.error('Invalid mode. Use "live" or "directory".');
  }
})();
