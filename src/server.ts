import dotenv from 'dotenv';
dotenv.config();

import { createApp } from './app';

const { app } = createApp();
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`[OfferTrust Backend] Server running securely at http://localhost:${PORT}`);
  console.log(`[OfferTrust Backend] Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`[OfferTrust Backend] Database: SQLite / Prisma ORM ready`);
});
