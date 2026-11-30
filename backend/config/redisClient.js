import { createClient } from 'redis';
import 'dotenv/config';

const redisClient = process.env.REDIS_URL
  ? createClient({
      url: process.env.REDIS_URL,
      disableOfflineQueue: true,
      socket: { connectTimeout: 1000, reconnectStrategy: false },
    })
  : null;

if (redisClient) {
  redisClient.on('error', (err) => console.warn('Redis unavailable:', err.message));
  await redisClient.connect().catch(() => {
    console.warn('Stop lookups will use MongoDB.');
  });
}

export default redisClient;
