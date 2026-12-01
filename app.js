const form = document.getElementById("receipt-form");
const byId = (id) => document.getElementById(id);
const currency = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const frenchCurrency = new Intl.NumberFormat("fr-CD", { style: "currency", currency: "USD" });
const today = new Date();
const requestTime = { value: new Date() };

byId("receipt-number").value = `R-${today.getFullYear()}-${String(today.getTime()).slice(-5)}`;

function numberFrom(input) {
  const value = Number(input.value);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function setText(id, value) {
  byId(id).textContent = value;
}

function showInvalidReceipt(message) {
  setText("invalid-link-title", "Ce lien de reçu n’est pas valide");
  setText("invalid-link-message", message);
  document.body.classList.add("invalid-receipt");
}

function getReceiptData() {
  return {
    businessName: byId("business-name").value.trim() || "Your Business",
    recipientNumber: byId("recipient-number").value.trim(),
    number: byId("receipt-number").value.trim() || "—",
    requestedAt: requestTime.value.toISOString(),
    amount: numberFrom(byId("receipt-amount"))
  };
}

function renderReceipt(data = getReceiptData(), french = false) {
  const amount = Number.isFinite(data.amount) ? Math.max(0, data.amount) : 0;
  const formatCurrency = french ? frenchCurrency : currency;
  setText("preview-business-name", data.businessName || "Your Business");
  setText("request-amount", formatCurrency.format(amount));
  setText("detail-recipient-name", data.businessName || "Your Business");
  setText("detail-recipient-number", data.recipientNumber || "—");
  setText("detail-amount", formatCurrency.format(amount));
  setText("detail-reference", data.number || "—");

  const requestedAt = data.requestedAt ? new Date(data.requestedAt) : null;
  const formattedDateTime = requestedAt && Number.isFinite(requestedAt.getTime())
    ? requestedAt.toLocaleString(french ? "fr-CD" : undefined)
    : data.date ? new Date(`${data.date}T00:00:00`).toLocaleDateString(french ? "fr-CD" : undefined) : "—";
  setText("detail-date-time", formattedDateTime);
}

function decodeReceipt(encoded) {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid receipt data");
  }

  const legacyItemsValid = Array.isArray(data.items) && data.items.every((item) =>
    item && Number.isFinite(item.quantity) && item.quantity >= 0 &&
    Number.isFinite(item.price) && item.price >= 0);
  const legacyTotal = Number.isFinite(data.total)
    ? data.total
    : legacyItemsValid
      ? data.items.reduce((sum, item) => sum + item.quantity * item.price, 0)
      : NaN;
  data.amount = Number.isFinite(data.amount) ? data.amount : legacyTotal;
  data.businessName = typeof data.businessName === "string" ? data.businessName : "";
  data.recipientNumber = typeof data.recipientNumber === "string" ? data.recipientNumber : "";
  data.number = typeof data.number === "string" ? data.number : "";
  data.requestedAt = typeof data.requestedAt === "string" ? data.requestedAt : "";
  if (!data.businessName || !data.number || !Number.isFinite(data.amount) || data.amount < 0) {
    throw new Error("Invalid receipt data");
  }
  return data;
}

function showSharedReceipt(data) {
  renderReceipt(data, true);
  document.body.classList.add("shared-view");
  document.title = "Demande de paiement Airtel";
  setText("page-eyebrow", "DEMANDE DE PAIEMENT");
  setText("page-heading", "Vérifiez la demande.");
  setText("page-description", "Vérifiez les détails de la demande de paiement Airtel.");
  setText("brand-title", "Détails de la transaction");
  setText("receipt-label", "DEMANDE DE PAIEMENT");
  setText("payment-status-title", "Paiement en attente");
  setText("payment-due-copy", "à payer à Airtel");
  setText("payment-status-note", "Ceci est une confirmation de reçu de paiement.");
  setText("detail-label-recipient-name", "Nom du bénéficiaire");
  setText("detail-label-recipient-number", "Numéro du bénéficiaire");
  setText("detail-label-amount", "Montant à payer");
  setText("detail-label-operator", "Opérateur");
  setText("detail-operator", "Airtel");
  setText("detail-label-reference", "Référence de la demande");
  setText("detail-label-date-time", "Date et heure de la demande");
  setText("accept-payment", "Accepter le paiement");
  byId("payment-status").classList.remove("hidden");
  byId("transaction-details").classList.remove("hidden");
  byId("receipt-preview").classList.add("request-view");
  byId("preview-hint").classList.add("hidden");
  byId("shared-payment").classList.remove("hidden");
  byId("accept-payment").addEventListener("click", () => {
    byId("accept-payment").disabled = true;
    document.body.classList.add("payment-flow");
    setText("brand-title", "Airtel Money DRC");
    setText("payment-initiating-title", "Initialisation du paiement");
    setText("payment-initiating-copy", "Connexion à Airtel Money DRC…");
    byId("payment-initiating").classList.remove("hidden");
    window.setTimeout(() => {
      if (!document.body.classList.contains("payment-flow")) {
        return;
      }
      window.location.assign("https://airtel-money-congo-zuyw.onrender.com");
    }, 4000);
  });
}

function markGeneratedLinkStale() {
  const result = byId("share-result");
  if (result.classList.contains("hidden")) {
    return;
  }
  byId("share-link").value = "";
  byId("copy-link").disabled = true;
  setText("share-status", "Receipt details changed. Generate a new link before sharing.");
  byId("share-status").classList.add("error");
}

form.addEventListener("input", () => {
  renderReceipt();
  markGeneratedLinkStale();
});
form.addEventListener("change", () => {
  renderReceipt();
  markGeneratedLinkStale();
});
byId("print-button").addEventListener("click", () => window.print());
byId("generate-link").addEventListener("click", async () => {
  const status = byId("share-status");
  const missingField = [
    ["business-name", "Enter a recipient name."],
    ["recipient-number", "Enter the Airtel recipient number."],
    ["receipt-amount", "Enter an amount greater than zero."]
  ].find(([id]) => !byId(id).value.trim() || (id === "receipt-amount" && numberFrom(byId(id)) === 0));
  if (missingField) {
    byId("share-result").classList.remove("hidden");
    byId("copy-link").disabled = true;
    status.textContent = missingField[1];
    status.classList.add("error");
    byId(missingField[0]).focus();
    return;
  }

  byId("share-result").classList.remove("hidden");
  byId("copy-link").disabled = true;
  status.textContent = "Creating short link…";
  status.classList.remove("error");

  const generateButton = byId("generate-link");
  const formInputs = Array.from(form.querySelectorAll("input"));
  generateButton.disabled = true;
  formInputs.forEach((input) => { input.disabled = true; });
  try {
    const response = await fetch("/api/receipts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        businessName: byId("business-name").value.trim(),
        recipientNumber: byId("recipient-number").value.trim(),
        amount: numberFrom(byId("receipt-amount"))
      })
    });

    let result = {};
    try {
      result = await response.json();
    } catch {
      if (response.ok) {
        throw new Error("The short-link service returned an invalid response.");
      }
    }
    if (!response.ok) {
      throw new Error(result.error || `Short-link service error (${response.status}).`);
    }
    if (!result.id || !result.receipt) {
      throw new Error("The short-link service returned incomplete receipt data.");
    }

    const data = result.receipt;
    byId("receipt-number").value = data.number;
    requestTime.value = new Date(data.requestedAt);
    renderReceipt(data);
    byId("share-link").value = new URL(`/r/${encodeURIComponent(result.id)}`, window.location.origin).href;
    byId("copy-link").disabled = false;
    status.textContent = "Short link ready to share.";
  } catch (error) {
    status.textContent = error instanceof Error
      ? error.message
      : "Unable to create the short link. Check the service and try again.";
    status.classList.add("error");
  } finally {
    generateButton.disabled = false;
    formInputs.forEach((input) => { input.disabled = false; });
  }
});
byId("copy-link").addEventListener("click", async () => {
  const linkInput = byId("share-link");
  const status = byId("share-status");
  try {
    await navigator.clipboard.writeText(linkInput.value);
    status.textContent = "Link copied.";
    status.classList.remove("error");
  } catch {
    linkInput.focus();
    linkInput.select();
    status.textContent = "Copy wasn’t available here. The link is selected so you can copy it manually.";
    status.classList.add("error");
  }
});

renderReceipt();

const shortLinkMatch = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)\/?$/);
if (shortLinkMatch) {
  fetch(`/api/receipts/${encodeURIComponent(shortLinkMatch[1])}`)
    .then(async (response) => {
      let result = {};
      try {
        result = await response.json();
      } catch {
        throw new Error("Le service de reçu a renvoyé une réponse invalide.");
      }
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("Ce lien de reçu est introuvable.");
        }
        throw new Error(`Impossible de charger le reçu (erreur ${response.status}).`);
      }
      if (!result.receipt) {
        throw new Error("Le service n’a renvoyé aucune information sur le reçu.");
      }
      showSharedReceipt(result.receipt);
    })
    .catch((error) => {
      const message = error instanceof Error
        ? error.message
        : "Impossible de charger le reçu. Vérifiez votre connexion et réessayez.";
      showInvalidReceipt(message);
    });
} else if (window.location.hash.startsWith("#receipt=")) {
  try {
    const data = decodeReceipt(window.location.hash.slice("#receipt=".length));
    showSharedReceipt(data);
  } catch {
    showInvalidReceipt("Demandez à l’expéditeur un nouveau lien de demande de paiement.");
  }
}
