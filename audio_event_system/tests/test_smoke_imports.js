try {
  require('../detector');
  require('../classifier');
  require('../logger');
  require('../model_cnn');
  console.log('smoke imports ok');
} catch (e) {
  console.error('smoke imports failed', e);
  process.exit(1);
}
