const fs = require("fs");
const path = require("path");
const { program } = require("commander");

// Define our categories
const VALID_CATEGORIES = new Set([
  "hunger",
  "burping",
  "belly_pain",
  "discomfort",
  "tiredness"
]);

program
  .requiredOption("--dataset <dir>", "Kaggle dataset directory containing category subdirectories")
  .option("--out <file>", "output manifest file", "manifest.csv")
  .option("--split <ratio>", "train/test split ratio", "0.8")
  .parse(process.argv);

const opts = program.opts();
const trainTestSplit = parseFloat(opts.split);

// Validate dataset directory
if (!fs.existsSync(opts.dataset)) {
  console.error("Dataset directory does not exist:", opts.dataset);
  process.exit(1);
}

// Create manifests for train and test
const trainFiles = [];
const testFiles = [];

// Process each category directory
for (const category of VALID_CATEGORIES) {
  const categoryDir = path.join(opts.dataset, category);
  if (!fs.existsSync(categoryDir)) {
    console.warn(`Warning: Category directory not found: ${category}`);
    continue;
  }

  // Get all audio files in this category (including subdirectories)
  const getAllFiles = (dir) => {
    let results = [];
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const fullPath = path.join(dir, item);
      if (fs.statSync(fullPath).isDirectory()) {
        results = results.concat(getAllFiles(fullPath));
      } else if (/\.(wav|mp3)$/i.test(item)) {
        results.push(fullPath);
      }
    }
    return results;
  };

  const files = getAllFiles(categoryDir)
    .map(filePath => ({
      path: filePath,
      category: category
    }));

  // Shuffle files
  for (let i = files.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [files[i], files[j]] = [files[j], files[i]];
  }

  // Split into train and test
  const splitIndex = Math.floor(files.length * trainTestSplit);
  const trainSet = files.slice(0, splitIndex);
  const testSet = files.slice(splitIndex);

  // Add to manifests
  trainFiles.push(...trainSet.map(f => `${f.path},${f.category}`));
  testFiles.push(...testSet.map(f => `${f.path},${f.category}`));
}

// Write manifests
const trainManifest = opts.out.replace(".csv", "_train.csv");
const testManifest = opts.out.replace(".csv", "_test.csv");

fs.writeFileSync(trainManifest, trainFiles.join("\n") + "\n");
fs.writeFileSync(testManifest, testFiles.join("\n") + "\n");

console.log("Dataset statistics:");
console.log("Training samples:", trainFiles.length);
console.log("Testing samples:", testFiles.length);
console.log("Wrote train manifest:", trainManifest);
console.log("Wrote test manifest:", testManifest);
