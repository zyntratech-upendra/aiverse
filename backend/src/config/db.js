const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {
  console.warn('Could not set custom DNS servers:', e.message);
}
const mongoose = require('mongoose');

// Increase query buffer timeout to 30 seconds for initial cold connections
mongoose.set('bufferTimeoutMS', 30000);

let connectionPromise = null;

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connectDB = async () => {
  // If already connected, return immediately
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // If a connection attempt is currently in progress, return the active promise
  if (connectionPromise) {
    return connectionPromise;
  }

  const mongoURI = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/ai-verse';

  connectionPromise = (async () => {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        console.log(`MongoDB connection attempt ${attempt}/${MAX_RETRIES}...`);
        const conn = await mongoose.connect(mongoURI, {
          maxPoolSize: 50,
          minPoolSize: 2,
          family: 4,
          maxIdleTimeMS: 120000,
          serverSelectionTimeoutMS: 20000,
          connectTimeoutMS: 20000,
          socketTimeoutMS: 45000,
          heartbeatFrequencyMS: 10000,
          retryWrites: true,
          retryReads: true,
        });

        const host = conn.connection?.host || mongoose.connection?.host || 'remote-cluster';
        const name = conn.connection?.name || mongoose.connection?.name || 'ai-verse';
        console.log(`MongoDB Connected: ${host}/${name} (Pool: min=2, max=50)`);
        return conn;
      } catch (error) {
        console.error(`MongoDB Connection Error (attempt ${attempt}/${MAX_RETRIES}): ${error.message}`);
        if (attempt < MAX_RETRIES) {
          const delay = RETRY_DELAY_MS * attempt;
          console.log(`Retrying in ${delay / 1000}s...`);
          await sleep(delay);
        } else {
          console.error('All MongoDB connection attempts failed. Server will start without DB.');
          throw error;
        }
      }
    }
  })()
    .catch((err) => {
      connectionPromise = null;
      throw err;
    });

  return connectionPromise;
};

mongoose.connection.on('disconnected', () => {
  connectionPromise = null;
  console.warn('MongoDB disconnected. Will reconnect on next request...');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB runtime error:', err);
});

mongoose.connection.on('reconnected', () => {
  console.log('MongoDB reconnected successfully.');
});

module.exports = connectDB;
