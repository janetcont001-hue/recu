"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createApp, createReceiptStore } = require("../server");

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "receipt-test-"));
const store = createReceiptStore(dataDirectory);
const authHeader = `Basic ${Buffer.from("admin:test-secret").toString("base64")}`;
const server = createApp(store, "test-secret").listen(0, "127.0.0.1");
let baseUrl;

before(async () => {
  if (!server.listening) {
    await new Promise((resolve) => server.once("listening", resolve));
  }
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  fs.rmSync(dataDirectory, { recursive: true, force: true });
});

test("creates a short link and loads its receipt from a JSON file", async () => {
  const response = await fetch(`${baseUrl}/api/receipts`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: authHeader },
    body: JSON.stringify({
      businessName: "Sample Shop",
      recipientNumber: "+243 812 345 678",
      amount: 350
    })
  });

  assert.equal(response.status, 201);
  const created = await response.json();
  assert.match(created.id, /^[A-Za-z0-9_-]{12}$/);
  assert.equal(created.receipt.businessName, "Sample Shop");
  assert.equal(created.receipt.recipientNumber, "+243 812 345 678");
  assert.equal(created.receipt.amount, 350);
  assert.match(created.receipt.number, /^R-\d{4}-[A-F0-9]{8}$/);

  const storedReceipt = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, `${created.id}.json`), "utf8")
  );
  assert.deepEqual(storedReceipt, created.receipt);

  const pageResponse = await fetch(`${baseUrl}/r/${created.id}`);
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get("content-type"), /text\/html/);
  const page = await pageResponse.text();
  assert.match(page, /href="\/styles\.css"/);
  assert.match(page, /src="\/app\.js"/);
  assert.match(page, /classList\.add\("receipt-route"\)/);
  assert.match(page, /Chargement de la demande de paiement/);

  const styleResponse = await fetch(`${baseUrl}/styles.css`);
  assert.equal(styleResponse.status, 200);
  const scriptResponse = await fetch(`${baseUrl}/app.js`);
  assert.equal(scriptResponse.status, 200);

  const loadedResponse = await fetch(`${baseUrl}/api/receipts/${created.id}`);
  assert.equal(loadedResponse.status, 200);
  assert.deepEqual((await loadedResponse.json()).receipt, created.receipt);
});

test("protects the generator and receipt creation with admin authentication", async () => {
  const unauthenticatedPage = await fetch(`${baseUrl}/`, { redirect: "manual" });
  assert.equal(unauthenticatedPage.status, 401);
  assert.match(unauthenticatedPage.headers.get("www-authenticate"), /^Basic realm=/);

  const authorizedPage = await fetch(`${baseUrl}/`, {
    headers: { authorization: authHeader }
  });
  assert.equal(authorizedPage.status, 200);

  const unauthenticatedCreate = await fetch(`${baseUrl}/api/receipts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      businessName: "Sample Shop",
      recipientNumber: "+243 812 345 678",
      amount: 350
    })
  });
  assert.equal(unauthenticatedCreate.status, 401);
});

test("rejects invalid receipt fields", async () => {
  const response = await fetch(`${baseUrl}/api/receipts`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: authHeader },
    body: JSON.stringify({
      businessName: "Sample Shop",
      recipientNumber: "not-a-phone-number",
      amount: 0
    })
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /phone number/);
});

test("returns 404 for unknown short links", async () => {
  const response = await fetch(`${baseUrl}/api/receipts/AAAAAAAAAAAA`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "Receipt not found.");
});
