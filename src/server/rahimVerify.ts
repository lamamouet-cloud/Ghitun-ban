import crypto from 'node:crypto';
import { dbQuery } from './db.ts';

export type VerifyDecision = 'VERIFIE' | 'EN_ATTENTE' | 'REFUSE' | 'EXAMEN_MANUEL';

export interface RahimVerifyInput {
  userId: string;
  rahimId: string;
  phone: string;
  phoneOtpVerified: boolean;
  firstName: string;
  lastName: string;
  city: string;
  dateOfBirth: string;
  documentType: string;
  documentNumber: string;
  partnerKycVerified?: boolean;
}

export interface RahimVerifyResult {
  verificationId: string;
  decision: VerifyDecision;
  riskScore: number;
  inconsistencies: string[];
  duplicateFound: boolean;
  personalInfoValid: boolean;
  partnerKycStatus: string;
}

export function generateImmutableRahimId(): string {
  const bytes = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `RM-CI-${bytes}`;
}

export async function runRahimVerifyEngine(input: RahimVerifyInput): Promise<RahimVerifyResult> {
  const inconsistencies: string[] = [];
  let riskScore = 10;

  // Step 1: Phone OTP verified check
  if (!input.phoneOtpVerified || !input.phone) {
    inconsistencies.push('Numéro de téléphone non vérifié par OTP.');
    riskScore += 30;
  }

  // Step 3: Personal info validation
  const firstOk = input.firstName.trim().length >= 2;
  const lastOk = input.lastName.trim().length >= 2;
  const cityOk = input.city.trim().length >= 2;
  const dobOk = /^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth.trim());
  const personalInfoValid = firstOk && lastOk && cityOk && dobOk;

  if (!personalInfoValid) {
    inconsistencies.push('Informations personnelles incomplètes ou date de naissance invalide.');
    riskScore += 20;
  } else {
    const birthYear = Number(input.dateOfBirth.slice(0, 4));
    const currentYear = new Date().getFullYear();
    const age = currentYear - birthYear;
    if (age < 18 || age > 105) {
      inconsistencies.push('Âge non conforme aux conditions réglementaires UEMOA (18+ ans).');
      riskScore += 45;
    }
  }

  // Step 4: Duplicate detection (phone & document hash)
  let duplicateFound = false;
  if (input.phone) {
    const phoneDup = await dbQuery<{ id: string }>(
      `SELECT id FROM users WHERE phone = $1 AND id <> $2 LIMIT 1`,
      [input.phone, input.userId]
    );
    if (phoneDup.rows.length > 0) {
      duplicateFound = true;
      inconsistencies.push('Doublon détecté : ce numéro de téléphone est déjà associé à un autre compte.');
      riskScore += 40;
    }
  }

  const cleanDoc = input.documentNumber.trim().toUpperCase();
  const docHash = cleanDoc
    ? crypto.createHash('sha256').update(`${input.documentType}:${cleanDoc}`).digest('hex')
    : '';
  const docMasked =
    cleanDoc.length > 4
      ? `${cleanDoc.slice(0, 3)}${'*'.repeat(Math.max(2, cleanDoc.length - 5))}${cleanDoc.slice(-2)}`
      : cleanDoc
        ? '****'
        : '';

  if (docHash) {
    const docDup = await dbQuery<{ user_id: string }>(
      `SELECT user_id FROM kyc_verifications WHERE document_number_hash = $1 AND user_id <> $2 LIMIT 1`,
      [docHash, input.userId]
    );
    if (docDup.rows.length > 0) {
      duplicateFound = true;
      inconsistencies.push('Doublon détecté : pièce d’identité déjà enregistrée sur un autre dossier.');
      riskScore += 45;
    }
  }

  // Step 5: Accredited KYC Partner Adapter check (NEVER invents valid documents)
  const hasKycPartnerKey = Boolean(process.env.KYC_PARTNER_API_KEY);
  let partnerKycStatus = 'NOT_SUBMITTED';
  if (input.documentType && input.documentType !== 'none' && cleanDoc) {
    if (hasKycPartnerKey && input.partnerKycVerified) {
      partnerKycStatus = 'VERIFIED_PARTNER';
    } else {
      partnerKycStatus = 'PENDING_PARTNER';
      inconsistencies.push(
        hasKycPartnerKey
          ? 'Vérification documentaire en attente de réponse du prestataire KYC agréé.'
          : 'Document enregistré pour revue humaine (connecteur prestataire KYC agréé non branché).'
      );
    }
  } else {
    inconsistencies.push('Pièce d’identité officielle non fournie.');
    riskScore += 15;
  }

  // Step 6 & 7: Risk Evaluation
  riskScore = Math.min(100, riskScore);

  const cfgRes = await dbQuery<{ auto_kyc_max_risk_score: number }>(
    `SELECT auto_kyc_max_risk_score FROM system_configs WHERE id = $1 LIMIT 1`,
    ['active']
  );
  const maxAutoRisk = Number(cfgRes.rows[0]?.auto_kyc_max_risk_score ?? 30);

  // Step 8: Decision
  let decision: VerifyDecision = 'EN_ATTENTE';
  if (duplicateFound || riskScore >= 75) {
    decision = 'EXAMEN_MANUEL';
  } else if (
    input.phoneOtpVerified &&
    personalInfoValid &&
    partnerKycStatus === 'VERIFIED_PARTNER' &&
    riskScore <= maxAutoRisk
  ) {
    decision = 'VERIFIE';
  } else if (partnerKycStatus === 'PENDING_PARTNER' || inconsistencies.length > 0) {
    decision = cleanDoc ? 'EXAMEN_MANUEL' : 'EN_ATTENTE';
  }

  const verificationId = `ver_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  await dbQuery(
    `INSERT INTO kyc_verifications (
      id, user_id, rahim_id, phone_otp_verified, personal_info_valid, duplicate_check_passed,
      document_type, document_number_hash, document_number_masked, partner_kyc_status,
      inconsistencies_json, risk_score, decision, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      verificationId,
      input.userId,
      input.rahimId,
      input.phoneOtpVerified ? 1 : 0,
      personalInfoValid ? 1 : 0,
      duplicateFound ? 0 : 1,
      input.documentType || 'none',
      docHash,
      docMasked,
      partnerKycStatus,
      JSON.stringify(inconsistencies),
      riskScore,
      decision,
      now,
      now,
    ]
  );

  await dbQuery(
    `UPDATE users SET kyc_status = $1, risk_score = $2, kyc_level = $3, updated_at = $4 WHERE id = $5`,
    [decision, riskScore, decision === 'VERIFIE' ? 2 : 1, now, input.userId]
  );

  return {
    verificationId,
    decision,
    riskScore,
    inconsistencies,
    duplicateFound,
    personalInfoValid,
    partnerKycStatus,
  };
}
