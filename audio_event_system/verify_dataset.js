const fs = require('fs');
const path = require('path');
const { glob } = require('glob');

const CATEGORIES = ['hunger', 'burping', 'belly_pain', 'discomfort', 'tiredness'];
const DATASET_DIR = path.join(__dirname, 'dataset');

async function verifyDataset() {
    console.log('Verifying dataset structure...\n');
    
    // Check if dataset directory exists
    if (!fs.existsSync(DATASET_DIR)) {
        console.error('Error: dataset directory not found!');
        process.exit(1);
    }

    let totalFiles = 0;
    const summary = {};

    // Check each category directory
    for (const category of CATEGORIES) {
        const categoryPath = path.join(DATASET_DIR, category);
        
        if (!fs.existsSync(categoryPath)) {
            console.error(`Error: ${category} directory not found!`);
            process.exit(1);
        }

        // Count audio files in category
        const files = await glob('**/*.wav', { cwd: categoryPath });
        summary[category] = files.length;
        totalFiles += files.length;

        console.log(`${category}: ${files.length} files`);
    }

    console.log('\nTotal files:', totalFiles);
    
    if (totalFiles === 0) {
        console.log('\nNo audio files found. Please add your dataset files to the appropriate category folders.');
        console.log('\nExpected structure:');
        console.log('dataset/');
        CATEGORIES.forEach(cat => {
            console.log(`  └── ${cat}/`);
            console.log('       └── *.wav files');
        });
    } else {
        console.log('\nDataset structure verified successfully!');
    }
}

verifyDataset().catch(console.error);