import { jsPDF } from 'jspdf';
import type { TransactionDoc, UserAccount, UserIbanDoc, UserPrivateProfile, WalletDoc } from '../types/rahim';
import { formatFCFA } from './uemoa';

function savePdfDocument(doc: jsPDF, filename: string) {
  const nativeBridge =
    typeof window !== 'undefined'
      ? (window as unknown as { RahimNative?: { saveBase64Pdf?: (name: string, b64: string) => void } }).RahimNative
      : undefined;

  if (nativeBridge?.saveBase64Pdf) {
    const dataUri = doc.output('datauristring');
    const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
    nativeBridge.saveBase64Pdf(filename, base64);
    return;
  }
  doc.save(filename);
}

function drawRahimPdfHeader(doc: jsPDF, subtitle: string) {
  // Deep Midnight Blue Header Bar
  doc.setFillColor(7, 20, 46); // #07142E
  doc.rect(0, 0, 210, 38, 'F');

  // Electric Blue Mark
  doc.setFillColor(0, 87, 255); // #0057FF
  doc.roundedRect(16, 10, 14, 14, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('R', 20.6, 19.5);

  // Brand Title
  doc.setFontSize(16);
  doc.text('RAHIM MONEY', 35, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(180, 205, 255);
  doc.text(subtitle, 35, 23);

  doc.setFontSize(8);
  doc.text('Zone UEMOA · Devise FCFA (XOF)', 194, 17, { align: 'right' });
  doc.text(`Émis le ${new Date().toLocaleString('fr-FR')}`, 194, 23, { align: 'right' });
}

function getStatusLabelAndColor(tx: TransactionDoc): {
  label: string;
  rgb: [number, number, number];
  isSuccess: boolean;
} {
  if (tx.status === 'completed') {
    return { label: 'CONFIRMÉ (PRODUCTION)', rgb: [5, 150, 105], isSuccess: true };
  }
  if (tx.status === 'sandbox_settled') {
    return { label: 'EXÉCUTÉ — BAC À SABLE (TEST)', rgb: [217, 119, 6], isSuccess: true };
  }
  if (tx.status === 'awaiting_provider') {
    return { label: 'EN ATTENTE DE PRESTATAIRE AGRÉÉ', rgb: [180, 83, 9], isSuccess: false };
  }
  return { label: 'ÉCHOUÉ / REJETÉ', rgb: [220, 38, 38], isSuccess: false };
}

export function buildTransactionReceiptPdf(
  tx: TransactionDoc,
  sender?: { displayName: string; rahimTag: string; rahimId?: string }
): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawRahimPdfHeader(doc, 'JUSTIFICATIF OFFICIEL D’OPÉRATION FINANCIÈRE');

  const st = getStatusLabelAndColor(tx);
  const receiptNum = `REC-${tx.reference.replace(/[^A-Z0-9-]/gi, '')}`;
  const createdStr = tx.createdAt
    ? new Date(String(tx.createdAt)).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })
    : new Date().toLocaleString('fr-FR');

  // Status banner (NEVER prints "Succès" if failed/rejected/awaiting_provider)
  doc.setFillColor(245, 248, 255);
  doc.roundedRect(16, 46, 178, 30, 4, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(st.rgb[0], st.rgb[1], st.rgb[2]);
  doc.text(st.label, 22, 55);

  doc.setTextColor(7, 20, 46);
  doc.setFontSize(22);
  doc.text(`${tx.direction === 'credit' ? '+' : '-'}${formatFCFA(tx.amount)}`, 22, 67);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 105, 130);
  doc.text(`N° Reçu : ${receiptNum}`, 188, 55, { align: 'right' });
  doc.text(`Environnement : ${tx.environment === 'sandbox' ? 'Bac à Sable (Test)' : 'Production'}`, 188, 62, {
    align: 'right',
  });

  // Details table
  const rows: [string, string][] = [
    ['Identifiant transaction', tx.id],
    ['Référence de confirmation', tx.reference],
    ['Type d’opération', `${tx.type.toUpperCase()} (${tx.channel.toUpperCase()})`],
    ['Expéditeur', sender ? `${sender.displayName} (@${sender.rahimTag})` : 'Titulaire RAHIM MONEY'],
    ['Identifiant RAHIM expéditeur', sender?.rahimId || '—'],
    ['Bénéficiaire / Destinataire', tx.recipientName || '—'],
    ['Identifiant bénéficiaire', tx.recipientIdentifier || '—'],
    ['Montant principal', formatFCFA(tx.amount)],
    ['Frais appliqués', formatFCFA(tx.fee)],
    ['Montant total débité', formatFCFA(tx.totalAmount)],
    ['Date et heure exactes', createdStr],
    ['Prestataire / Passerelle', tx.providerName || 'RAHIM MONEY'],
    ['Statut détaillé', tx.providerStatus || st.label],
    ['Motif / Description', tx.description || '—'],
  ];

  let y = 88;
  doc.setFontSize(9.5);
  rows.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(250, 251, 254);
      doc.rect(16, y - 5, 178, 9, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 20, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, 102);
    doc.text(wrapped[0] || '—', 190, y, { align: 'right' });
    y += 9;
  });

  // Compliance footer note
  doc.setDrawColor(226, 232, 240);
  doc.line(16, 250, 194, 250);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    st.isSuccess
      ? 'Document généré par le système comptable RAHIM MONEY. Conservez ce justificatif pour toute réclamation.'
      : 'ATTENTION : Ce document atteste d’une opération non réglée ou en attente de confirmation prestataire. Il ne vaut pas preuve de paiement définitif.',
    16,
    258,
    { maxWidth: 178 }
  );
  doc.text('RAHIM MONEY · Côte d’Ivoire & Zone UEMOA · Support : @rahimmoney.ci', 16, 272);

  return doc;
}

export function downloadTransactionReceiptPdf(
  tx: TransactionDoc,
  sender?: { displayName: string; rahimTag: string; rahimId?: string }
) {
  const doc = buildTransactionReceiptPdf(tx, sender);
  savePdfDocument(doc, `recu-rahim-${tx.reference}.pdf`);
}

export async function shareTransactionReceiptPdf(
  tx: TransactionDoc,
  sender?: { displayName: string; rahimTag: string; rahimId?: string }
): Promise<'shared' | 'downloaded'> {
  const doc = buildTransactionReceiptPdf(tx, sender);
  const blob = doc.output('blob');
  const fileName = `recu-rahim-${tx.reference}.pdf`;
  const file = new File([blob], fileName, { type: 'application/pdf' });

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      title: `Reçu RAHIM MONEY — ${tx.reference}`,
      text: `Justificatif d'opération ${tx.recipientName} (${formatFCFA(tx.amount)})`,
      files: [file],
    });
    return 'shared';
  }
  savePdfDocument(doc, fileName);
  return 'downloaded';
}

export function downloadMonthlyStatementPdf(params: {
  monthKey: string; // YYYY-MM or ALL
  account: UserAccount;
  profile: UserPrivateProfile | null;
  wallet: WalletDoc;
  transactions: TransactionDoc[];
}) {
  const { monthKey, account, profile, wallet, transactions } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const label = monthKey === 'ALL' ? 'RELEVÉ COMPLET DE COMPTE' : `RELEVÉ MENSUEL — ${monthKey}`;
  drawRahimPdfHeader(doc, label);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Titulaire : ${account.displayName} (@${account.rahimTag})`, 16, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`ID RAHIM : ${account.rahimId || account.uid} · Tél : ${profile?.phone || 'Non renseigné'}`, 16, 54);
  doc.text(
    `Solde Production : ${formatFCFA(wallet.mainBalance)} · Solde Bac à Sable : ${formatFCFA(wallet.sandboxBalance)}`,
    16,
    60
  );

  const filtered =
    monthKey === 'ALL'
      ? transactions
      : transactions.filter((t) => String(t.createdAt || '').startsWith(monthKey));

  const totalVolume = filtered.reduce((acc, t) => acc + t.amount, 0);
  const totalFees = filtered.reduce((acc, t) => acc + t.fee, 0);
  doc.text(
    `Nombre d'opérations : ${filtered.length} · Volume : ${formatFCFA(totalVolume)} · Frais : ${formatFCFA(totalFees)}`,
    16,
    66
  );

  // Table header
  let y = 78;
  doc.setFillColor(7, 20, 46);
  doc.rect(16, y - 5, 178, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Date', 18, y);
  doc.text('Référence', 42, y);
  doc.text('Bénéficiaire / Libellé', 78, y);
  doc.text('Statut', 138, y);
  doc.text('Montant', 191, y, { align: 'right' });

  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  if (filtered.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.text('Aucune opération enregistrée sur cette période.', 18, y);
  } else {
    filtered.slice(0, 38).forEach((t, idx) => {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(16, y - 4.5, 178, 6.5, 'F');
      }
      const dateStr = t.createdAt ? new Date(String(t.createdAt)).toLocaleDateString('fr-FR') : '—';
      doc.setTextColor(15, 23, 42);
      doc.text(dateStr, 18, y);
      doc.text(t.reference.slice(0, 18), 42, y);
      doc.text((t.recipientName || t.description).slice(0, 28), 78, y);
      doc.text(t.status === 'sandbox_settled' ? 'Sandbox' : t.status === 'completed' ? 'Confirmé' : 'En attente', 138, y);
      doc.text(`${t.direction === 'credit' ? '+' : '-'}${formatFCFA(t.totalAmount)}`, 191, y, { align: 'right' });
      y += 6.5;
    });
  }

  savePdfDocument(doc, `releve-rahim-${monthKey}.pdf`);
}

export function downloadIbanRibPdf(params: {
  ibanDoc: UserIbanDoc;
  account: UserAccount;
}) {
  const { ibanDoc, account } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawRahimPdfHeader(doc, 'ATTESTATION DE COORDONNÉES BANCAIRES (RIB / IBAN)');

  doc.setFillColor(245, 248, 255);
  doc.roundedRect(16, 48, 178, 34, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 87, 255);
  doc.text('IBAN OFFICIEL UEMOA', 22, 57);
  doc.setTextColor(7, 20, 46);
  doc.setFontSize(16);
  doc.text(ibanDoc.iban, 22, 68);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 105, 130);
  doc.text(`Statut de vérification : ${ibanDoc.status}`, 22, 76);

  const details: [string, string][] = [
    ['Titulaire du compte', ibanDoc.accountHolder],
    ['Identifiant RAHIM MONEY', `${account.rahimId || account.uid} (@${account.rahimTag})`],
    ['Établissement teneur', ibanDoc.bankName],
    ['Code Banque UEMOA', ibanDoc.bankCode || '—'],
    ['Code BIC / SWIFT', ibanDoc.bic || '—'],
    ['Devise autorisée', 'Franc CFA BCEAO (XOF)'],
    ['Date de mise à jour', ibanDoc.updatedAt ? new Date(ibanDoc.updatedAt).toLocaleDateString('fr-FR') : new Date().toLocaleDateString('fr-FR')],
  ];

  let y = 96;
  details.forEach(([k, v], i) => {
    if (i % 2 === 0) {
      doc.setFillColor(250, 251, 254);
      doc.rect(16, y - 5, 178, 9, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k, 20, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(v, 190, y, { align: 'right' });
    y += 9;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Ce document récapitule les coordonnées IBAN associées à votre compte RAHIM MONEY pour les virements bancaires et PI-SPI UEMOA.',
    16,
    255,
    { maxWidth: 178 }
  );

  savePdfDocument(doc, `rib-iban-rahim-${account.rahimTag}.pdf`);
}

export function downloadDepositRequestReceiptPdf(params: {
  deposit: {
    reference: string;
    operator: string;
    amount: number;
    targetAccount: string;
    providerTxRef: string;
    status: string;
    verificationNotes?: string;
    creditedAt?: string;
    createdAt: string;
  };
  account: UserAccount;
}) {
  const { deposit, account } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawRahimPdfHeader(doc, 'JUSTIFICATIF DE DEMANDE DE RECHARGE COMPTE');

  const isValidated = deposit.status === 'VALIDE';
  const isRejected = deposit.status === 'REFUSE';

  doc.setFillColor(245, 248, 255);
  doc.roundedRect(16, 46, 178, 30, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(isValidated ? 5 : isRejected ? 220 : 180, isValidated ? 150 : isRejected ? 38 : 83, isValidated ? 105 : isRejected ? 38 : 9);
  doc.text(`STATUT : ${deposit.status.replace('_', ' ')}`, 22, 55);
  doc.setTextColor(7, 20, 46);
  doc.setFontSize(22);
  doc.text(`+${formatFCFA(deposit.amount)}`, 22, 67);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 105, 130);
  doc.text(`Réf. RAHIM : ${deposit.reference}`, 188, 55, { align: 'right' });
  doc.text(`Opérateur : ${deposit.operator === 'ORANGE_MONEY' ? 'Orange Money CI' : 'Wave CI'}`, 188, 62, { align: 'right' });

  const rows: [string, string][] = [
    ['Titulaire bénéficiaire', `${account.displayName} (@${account.rahimTag})`],
    ['Identifiant RAHIM MONEY', account.rahimId || account.uid],
    ['Moyen de recharge', deposit.operator === 'ORANGE_MONEY' ? 'Orange Money (+225 0712629007)' : 'Wave (Paiement par lien)'],
    ['Référence opérateur soumise', deposit.providerTxRef],
    ['Compte / Lien destinataire', deposit.targetAccount],
    ['Montant déclaré', formatFCFA(deposit.amount)],
    ['Date de soumission', new Date(deposit.createdAt).toLocaleString('fr-FR')],
    ['Date de validation & crédit', deposit.creditedAt ? new Date(deposit.creditedAt).toLocaleString('fr-FR') : 'En attente de vérification'],
    ['Notes de vérification', deposit.verificationNotes || '—'],
  ];

  let y = 90;
  rows.forEach(([k, v], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(250, 251, 254);
      doc.rect(16, y - 5, 178, 9, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k, 20, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(v, 98);
    doc.text(wrapped[0] || '—', 190, y, { align: 'right' });
    y += 9;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    isValidated
      ? 'Recharge validée après contrôle réel par l’administration financière RAHIM MONEY et créditée sur le solde disponible.'
      : 'ATTENTION : Tant que le statut n’est pas VALIDÉ, aucun fonds n’a encore été crédité sur votre portefeuille.',
    16,
    256,
    { maxWidth: 178 }
  );
  savePdfDocument(doc, `recu-recharge-${deposit.reference}.pdf`);
}

export function downloadWithdrawalRequestReceiptPdf(params: {
  withdrawal: {
    reference: string;
    operator: string;
    destinationPhone: string;
    amount: number;
    status: string;
    payoutReference?: string;
    reviewNotes?: string;
    paidAt?: string;
    createdAt: string;
  };
  account: UserAccount;
}) {
  const { withdrawal, account } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawRahimPdfHeader(doc, 'JUSTIFICATIF DE DEMANDE DE RETRAIT');

  const isPaid = withdrawal.status === 'PAYE';
  const isRejected = withdrawal.status === 'REFUSE';

  doc.setFillColor(245, 248, 255);
  doc.roundedRect(16, 46, 178, 30, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(isPaid ? 5 : isRejected ? 220 : 180, isPaid ? 150 : isRejected ? 38 : 83, isPaid ? 105 : isRejected ? 38 : 9);
  doc.text(`STATUT : ${withdrawal.status.replace('_', ' ')}`, 22, 55);
  doc.setTextColor(7, 20, 46);
  doc.setFontSize(22);
  doc.text(`-${formatFCFA(withdrawal.amount)}`, 22, 67);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 105, 130);
  doc.text(`Réf. Retrait : ${withdrawal.reference}`, 188, 55, { align: 'right' });
  doc.text(`Vers : ${withdrawal.destinationPhone}`, 188, 62, { align: 'right' });

  const rows: [string, string][] = [
    ['Titulaire demandeur', `${account.displayName} (@${account.rahimTag})`],
    ['Identifiant RAHIM MONEY', account.rahimId || account.uid],
    ['Opérateur de versement', withdrawal.operator.replace('_', ' ')],
    ['Numéro bénéficiaire', withdrawal.destinationPhone],
    ['Montant retiré', formatFCFA(withdrawal.amount)],
    ['Référence de paiement opérateur', withdrawal.payoutReference || 'En attente de versement'],
    ['Date de demande', new Date(withdrawal.createdAt).toLocaleString('fr-FR')],
    ['Date de versement', withdrawal.paidAt ? new Date(withdrawal.paidAt).toLocaleString('fr-FR') : '—'],
    ['Observations conformité', withdrawal.reviewNotes || '—'],
  ];

  let y = 90;
  rows.forEach(([k, v], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(250, 251, 254);
      doc.rect(16, y - 5, 178, 9, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k, 20, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(v, 98);
    doc.text(wrapped[0] || '—', 190, y, { align: 'right' });
    y += 9;
  });

  savePdfDocument(doc, `recu-retrait-${withdrawal.reference}.pdf`);
}

export function downloadAdminBalanceOpReceiptPdf(op: {
  reference: string;
  userName: string;
  rahimId: string;
  direction: string;
  fundCategory: string;
  environment: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reason: string;
  status: string;
  requestedBy: string;
  approvedBy?: string;
  createdAt: string;
  resolvedAt?: string;
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  drawRahimPdfHeader(doc, 'CENTRE DE GESTION FINANCIÈRE — REÇU D’OPÉRATION SUR SOLDE');

  doc.setFillColor(245, 248, 255);
  doc.roundedRect(16, 46, 178, 30, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 87, 255);
  doc.text(`${op.direction} · ${op.fundCategory} (${op.environment.toUpperCase()})`, 22, 55);
  doc.setTextColor(7, 20, 46);
  doc.setFontSize(22);
  doc.text(`${op.direction === 'CREDIT' ? '+' : '-'}${formatFCFA(op.amount)}`, 22, 67);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 105, 130);
  doc.text(`Référence : ${op.reference}`, 188, 55, { align: 'right' });
  doc.text(`Statut : ${op.status}`, 188, 62, { align: 'right' });

  const rows: [string, string][] = [
    ['Client concerné', op.userName],
    ['Identifiant RAHIM MONEY', op.rahimId],
    ['Nature comptable', op.fundCategory],
    ['Environnement portefeuille', op.environment === 'sandbox' ? 'Bac à Sable (Fonds de test)' : 'Production (Solde réel)'],
    ['Solde avant opération', formatFCFA(op.balanceBefore)],
    ['Montant de l’opération', `${op.direction === 'CREDIT' ? '+' : '-'}${formatFCFA(op.amount)}`],
    ['Solde après opération', formatFCFA(op.balanceAfter)],
    ['Motif administratif', op.reason],
    ['Initié par (Admin)', op.requestedBy || '—'],
    ['Validé par (2e approbation)', op.approvedBy || '—'],
    ['Date de création', new Date(op.createdAt).toLocaleString('fr-FR')],
    ['Date d’exécution', op.resolvedAt ? new Date(op.resolvedAt).toLocaleString('fr-FR') : 'En attente'],
  ];

  let y = 90;
  rows.forEach(([k, v], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(250, 251, 254);
      doc.rect(16, y - 5, 178, 9, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k, 20, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(v, 98);
    doc.text(wrapped[0] || '—', 190, y, { align: 'right' });
    y += 9;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Document comptable immuable du Centre de Gestion Financière RAHIM MONEY. Enregistré en partie double dans le Grand Livre.',
    16,
    258,
    { maxWidth: 178 }
  );
  savePdfDocument(doc, `recu-cgf-${op.reference}.pdf`);
}

