import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Transaction } from '../types';
import { formatFCFA, formatTransactionDate } from '../utils/formatters';

export const ReceiptService = {
  /**
   * Construit le document HTML certifié du reçu
   */
  generateHtmlReceipt(tx: Transaction): string {
    return `
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Reçu Officiel RAHIM MONEY - ${tx.reference}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            background-color: #f8fafc;
            color: #0f172a;
            margin: 0;
            padding: 30px 20px;
          }
          .container {
            max-width: 480px;
            margin: 0 auto;
            background: #ffffff;
            border-radius: 20px;
            padding: 32px 24px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
            border: 1px solid #e2e8f0;
          }
          .header {
            text-align: center;
            border-bottom: 2px dashed #e2e8f0;
            padding-bottom: 20px;
            margin-bottom: 24px;
          }
          .logo {
            font-size: 24px;
            font-weight: 900;
            color: #1e60ff;
            letter-spacing: -0.5px;
            margin-bottom: 6px;
          }
          .tagline {
            font-size: 11px;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 1px;
          }
          .amount-block {
            text-align: center;
            margin-bottom: 28px;
          }
          .amount {
            font-size: 32px;
            font-weight: 800;
            color: #0f172a;
          }
          .status {
            display: inline-block;
            margin-top: 8px;
            padding: 4px 12px;
            background: #ecfdf5;
            color: #10b981;
            font-size: 12px;
            font-weight: 700;
            border-radius: 999px;
          }
          .row {
            display: flex;
            justify-content: space-between;
            padding: 10px 0;
            border-bottom: 1px solid #f1f5f9;
            font-size: 13px;
          }
          .row:last-child {
            border-bottom: none;
          }
          .label {
            color: #64748b;
          }
          .val {
            font-weight: 600;
            color: #0f172a;
            text-align: right;
          }
          .total-row {
            margin-top: 12px;
            padding-top: 14px;
            border-top: 2px solid #e2e8f0;
            font-size: 15px;
          }
          .total-row .val {
            font-weight: 800;
            color: #1e60ff;
          }
          .footer {
            margin-top: 28px;
            text-align: center;
            font-size: 10px;
            color: #94a3b8;
            line-height: 1.5;
            border-top: 1px dashed #e2e8f0;
            padding-top: 16px;
          }
          .signature {
            font-family: monospace;
            background: #f1f5f9;
            padding: 6px;
            border-radius: 6px;
            font-size: 9px;
            word-break: break-all;
            margin-top: 8px;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="logo">RAHIM MONEY</div>
            <div class="tagline">Plateforme Financière Agréée UEMOA · Côte d'Ivoire</div>
          </div>

          <div class="amount-block">
            <div class="amount">${formatFCFA(tx.amount)}</div>
            <div class="status">✓ OPÉRATION CONFIRMÉE</div>
          </div>

          <div class="row">
            <span class="label">Référence</span>
            <span class="val">${tx.reference}</span>
          </div>
          <div class="row">
            <span class="label">Date & Heure</span>
            <span class="val">${formatTransactionDate(tx.timestamp)}</span>
          </div>
          <div class="row">
            <span class="label">Type d'opération</span>
            <span class="val">${tx.category}</span>
          </div>
          <div class="row">
            <span class="label">Bénéficiaire / Destinataire</span>
            <span class="val">${tx.recipientName || tx.recipientPhone || '—'}</span>
          </div>
          ${
            tx.recipientPhone
              ? `<div class="row"><span class="label">Numéro</span><span class="val">${tx.recipientPhone}</span></div>`
              : ''
          }
          <div class="row">
            <span class="label">Montant net</span>
            <span class="val">${formatFCFA(tx.amount)}</span>
          </div>
          <div class="row">
            <span class="label">Frais de service (1%)</span>
            <span class="val">${formatFCFA(tx.fee)}</span>
          </div>
          <div class="row total-row">
            <span class="label">Total débité</span>
            <span class="val">${formatFCFA(tx.totalAmount)}</span>
          </div>

          <div class="footer">
            <div>Reçu officiel généré par RAHIM MONEY CI. Ne jetez pas sur la voie publique.</div>
            <div class="signature">SIG: ${tx.receiptSignature}</div>
          </div>
        </div>
      </body>
      </html>
    `;
  },

  /**
   * Crée un PDF et ouvre la feuille de partage native de l'appareil
   */
  async shareReceiptPdf(tx: Transaction): Promise<void> {
    try {
      const html = this.generateHtmlReceipt(tx);
      const { uri } = await Print.printToFileAsync({
        html,
        margins: { top: 20, bottom: 20, left: 20, right: 20 },
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          UTI: '.pdf',
          mimeType: 'application/pdf',
          dialogTitle: `Partager le reçu ${tx.reference}`,
        });
      }
    } catch (err) {
      console.error('Erreur partage de reçu:', err);
    }
  },
};
