// Vercel serverless entry point for the API.
//
// vercel.json rewrites every /api/* and /docs* request to this function. Vercel keeps the original
// URL in req.url, so the Express app's routes (/api/..., /docs) match as they do locally.
// `npm run build --prefix server` compiles the app to server/dist before Vercel bundles this file.
const { app } = require("../server/dist/app");

module.exports = app;
