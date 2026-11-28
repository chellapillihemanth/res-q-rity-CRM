// Run the renewal job once from the command line: npm run job:renewals
const { pool } = require('../config/db');
const { runRenewalJob } = require('./renewalJob');

runRenewalJob()
  .then(() => pool.end())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
