"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const app_1 = require("./app");
const { app } = (0, app_1.createApp)();
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`[OfferTrust Backend] Server running securely at http://localhost:${PORT}`);
    console.log(`[OfferTrust Backend] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[OfferTrust Backend] Database: SQLite / Prisma ORM ready`);
});
