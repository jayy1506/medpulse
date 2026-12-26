import mongoose from 'mongoose';

let listenersRegistered = false;
let reconnectTimer = null;
let isConnecting = false;

const scheduleReconnect = (delayMs = 5000) => {
  if (reconnectTimer || mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return;
  }
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    if (mongoose.connection.readyState === 0) {
      await connectDB({ retryAttempt: true });
    }
  }, delayMs);
  if (typeof reconnectTimer.unref === 'function') {
    reconnectTimer.unref();
  }
};

export const connectDB = async ({ retryAttempt = false } = {}) => {
  if (mongoose.connection.readyState === 1) return true;
  if (isConnecting) return false;

  isConnecting = true;
  try {
    if (!listenersRegistered) {
      listenersRegistered = true;
      mongoose.connection.on('error', (err) => {
        console.error('[Database Error]:', err.message);
      });
      mongoose.connection.on('disconnected', () => {
        if (isConnecting) return;
        console.warn('[Database Disconnected]: Scheduling MongoDB reconnect...');
        scheduleReconnect(5000);
      });
      mongoose.connection.on('connected', () => {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      });
    }

    if (!process.env.MONGODB_URI && process.env.NODE_ENV === 'production') {
      throw new Error('FATAL: MONGODB_URI environment variable is required in production (localhost fallback disabled).');
    }
    const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/nursing_lms';
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      heartbeatFrequencyMS: 10000,
      maxIdleTimeMS: 60000,
      maxPoolSize: 20,
      minPoolSize: 1
    });

    console.log(`[Database] MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
    return true;
  } catch (error) {
    console.error(`[Database] MongoDB Connection Warning: ${error.message}`);
    if (!retryAttempt) {
      console.warn('[Database Hint] Verify MONGODB_URI credentials and MongoDB Atlas Network Access (0.0.0.0/0).');
    }
    const nextDelay = error.message?.includes('bad auth') ? 60000 : 10000;
    scheduleReconnect(nextDelay);
    return false;
  } finally {
    isConnecting = false;
  }
};

