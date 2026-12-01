"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const { rateLimit } = require("express-rate-limit");

const idPattern = /^[A-Za-z0-9_-]{12}$/;
const publicFiles = {
  "/app.js": "app.js",
  "/styles.css": "styles.css"
};

function validateReceiptInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Enter valid receipt details." };
  }

  const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
  const recipientNumber = typeof body.recipientNumber === "string" ? body.recipientNumber.trim() : "";
  const amount = Number(body.amount);
  const phoneDigits = recipientNumber.replace(/\D/g, "");

  if (!businessName || businessName.length > 120) {
    return { error: "Recipient name must be between 1 and 120 characters." };
  }
  if (!/^[+()\d\s-]+$/.test(recipientNumber) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    return { error: "Enter a valid recipient phone number." };
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    return { error: "Amount must be greater than zero and no more than 100,000,000 USD." };
  }

  return {
    value: {
      businessName,
      recipientNumber,
      amount: Math.round(amount * 100) / 100
    }
  };
}

function sendFile(fileName) {
  return (req, res, next) => {
    res.sendFile(path.join(__dirname, fileName), (error) => {
      if (error) {
        next(error);
      }
    });
  };
}

function createReceiptStore(directory) {
  async function filePath(id) {
    await fs.mkdir(directory, { recursive: true });
    return path.join(directory, `${id}.json`);
  }

  return {
    async create(id, receipt) {
      const file = await filePath(id);
      await fs.writeFile(file, JSON.stringify(receipt), { flag: "wx" });
    },
    async get(id) {
      const file = await filePath(id);
      try {
        return JSON.parse(await fs.readFile(file, "utf8"));
      } catch (error) {
        if (error.code === "ENOENT") {
          return null;
        }
        throw error;
      }
    }
  };
}

function secureStringEqual(value, expected) {
  const valueBuffer = Buffer.from(value);
  const expectedBuffer = Buffer.from(expected);
  return valueBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(valueBuffer, expectedBuffer);
}

function createAdminAuth(adminPassword) {
  return (req, res, next) => {
    if (!adminPassword) {
      res.status(503).type("text").send("Admin access is not configured.");
      return;
    }

    const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(req.get("authorization") || "");
    if (match) {
      const credentials = Buffer.from(match[1], "base64").toString("utf8");
      const separator = credentials.indexOf(":");
      if (separator >= 0) {
        const username = credentials.slice(0, separator);
        const password = credentials.slice(separator + 1);
        if (username === "admin" && secureStringEqual(password, adminPassword)) {
          res.set("Cache-Control", "no-store");
          next();
          return;
        }
      }
    }

    res.set("WWW-Authenticate", 'Basic realm="Receipt Admin", charset="UTF-8"');
    res.status(401).type("text").send("Admin authentication required.");
  };
}

function createApp(store, adminPassword = process.env.ADMIN_PASSWORD) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "8kb" }));
  const requireAdmin = createAdminAuth(adminPassword);

  const createReceiptLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many receipt links created. Try again later." }
  });

  app.get("/healthz", (req, res) => res.json({ status: "ok" }));

  app.post("/api/receipts", requireAdmin, createReceiptLimit, async (req, res, next) => {
    const validated = validateReceiptInput(req.body);
    if (validated.error) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const id = crypto.randomBytes(9).toString("base64url");
    const createdAt = new Date();
    const receipt = {
      ...validated.value,
      number: `R-${createdAt.getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      requestedAt: createdAt.toISOString()
    };

    try {
      await store.create(id, receipt);
      res.status(201).json({ id, receipt });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/receipts/:id", async (req, res, next) => {
    const { id } = req.params;
    if (!idPattern.test(id)) {
      res.status(404).json({ error: "Receipt not found." });
      return;
    }

    try {
      const receipt = await store.get(id);
      if (!receipt) {
        res.status(404).json({ error: "Receipt not found." });
        return;
      }
      res.json({ receipt });
    } catch (error) {
      next(error);
    }
  });

  app.get("/r/:id", sendFile("index.html"));
  app.get("/", requireAdmin, sendFile("index.html"));
  app.get("/index.html", requireAdmin, sendFile("index.html"));
  for (const [route, fileName] of Object.entries(publicFiles)) {
    app.get(route, sendFile(fileName));
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    console.error("Request failed:", error.message);
    const status = Number.isInteger(error.status) && error.status < 500 ? error.status : 500;
    res.status(status).json({
      error: status === 400 ? "Request body must be valid JSON." : "Unable to process the request."
    });
  });

  return app;
}

async function start() {
  const receiptDirectory = process.env.RECEIPTS_DIR || path.join(__dirname, "data", "receipts");
  await fs.mkdir(receiptDirectory, { recursive: true });
  const app = createApp(createReceiptStore(receiptDirectory));
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Receipt service listening on port ${port}.`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Unable to start receipt service:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { createApp, createReceiptStore, validateReceiptInput };
