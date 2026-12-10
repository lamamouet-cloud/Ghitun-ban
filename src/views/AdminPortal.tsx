import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Banknote,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  Eye,
  FileWarning,
  KeyRound,
  Landmark,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Sun,
  TicketCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminApiFetch,
  getAdminSessionToken,
  setAdminSessionToken,
  type AdminPermission,
  type AdminProfile,
  type AdminRole,
} from '../services/adminApi';
import { formatFCFA } from '../services/uemoa';
import { RahimLogo } from '../components/RahimLogo';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { AdminFinanceCenterPanel, type FinanceCenterData } from '../components/AdminFinanceCenterPanel';

interface AdminPortalProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onExitAdmin: () => void;
}

type AdminTab =
  | 'dashboard'
  | 'users'
  | 'verify'
  | 'insurance'
  | 'credits'
  | 'sales'
  | 'cards'
  | 'ibans'
  | 'finance_center'
  | 'finance'
  | 'config'
  | 'team'
  | 'tickets'
  | 'security';

interface AdminStats {
  dbDriver: 'postgresql' | 'sqlite_preview';
  totalUsers: number;
  newUsers7d: number;
  verifiedUsers: number;
  pendingUsers: number;
  suspendedUsers: number;
  manualReviewUsers: number;
  totalTransactions: number;
  totalVolumeXof: number;
  failedTransactions: number;
  suspiciousTransactions: number;
  pendingTickets: number;
  pendingAdjustments: number;
  pendingDeposits?: number;
  pendingWithdrawals?: number;
  pendingBalanceOps?: number;
  pendingInsuranceRequests?: number;
  pendingCreditRequests?: number;
  pendingSalesProducts?: number;
  ledgerBalanced: boolean;
  ledgerDebits: number;
  ledgerCredits: number;
}

export function AdminPortal({ darkMode, onToggleDark, onExitAdmin }: AdminPortalProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [dbDriver, setDbDriver] = useState<'postgresql' | 'sqlite_preview'>('sqlite_preview');
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Bootstrap state
  const [bsUsername, setBsUsername] = useState('');
  const [bsEmail, setBsEmail] = useState('');
  const [bsPhone, setBsPhone] = useState('+225 ');
  const [bsFullName, setBsFullName] = useState('');
  const [bsPassword, setBsPassword] = useState('');
  const [bsChallenge, setBsChallenge] = useState<{
    challengeToken: string;
    totpSecret: string;
    totpUri: string;
  } | null>(null);
  const [bsTotp, setBsTotp] = useState('');

  // Login & 2FA recovery state
  const [loginId, setLoginId] = useState('');
  const [loginPwd, setLoginPwd] = useState('');
  const [loginTotp, setLoginTotp] = useState('');
  const [adminForgotMode, setAdminForgotMode] = useState(false);
  const [fpIdentifier, setFpIdentifier] = useState('');
  const [fpTotp, setFpTotp] = useState('');
  const [fpNewPwd, setFpNewPwd] = useState('');
  const [fpSuccess, setFpSuccess] = useState('');

  // Console state
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [globalNotice, setGlobalNotice] = useState('');
  const [globalError, setGlobalError] = useState('');

  // Users state
  const [userSearch, setUserSearch] = useState('');
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<{
    user: Record<string, unknown>;
    wallet: Record<string, unknown> | null;
    transactions: Record<string, unknown>[];
    devices: Record<string, unknown>[];
    kycHistory: Record<string, unknown>[];
    deletionRequests: Record<string, unknown>[];
    cards?: Record<string, unknown>[];
    iban?: Record<string, unknown> | null;
  } | null>(null);
  const [userActionReason, setUserActionReason] = useState('');
  const [deletionRequests, setDeletionRequests] = useState<Record<string, unknown>[]>([]);
  const [newUsrEmail, setNewUsrEmail] = useState('');
  const [newUsrPhone, setNewUsrPhone] = useState('+225 07 ');
  const [newUsrFirstName, setNewUsrFirstName] = useState('');
  const [newUsrLastName, setNewUsrLastName] = useState('');
  const [newUsrCity, setNewUsrCity] = useState('Abidjan');
  const [newUsrPassword, setNewUsrPassword] = useState('Rahim1234!');
  const [showAddUserModal, setShowAddUserModal] = useState(false);

  // Cards Admin state
  const [cardsData, setCardsData] = useState<{
    cards: Record<string, unknown>[];
    cardTransactions: Record<string, unknown>[];
  }>({ cards: [], cardTransactions: [] });
  const [cardTargetUserId, setCardTargetUserId] = useState('');
  const [cardAssignRequestId, setCardAssignRequestId] = useState('');
  const [cardTypeInput, setCardTypeInput] = useState<'virtual_uemoa_visa' | 'virtual_mastercard'>('virtual_uemoa_visa');
  const [cardBankInput, setCardBankInput] = useState('Ecobank Côte d’Ivoire');
  const [cardLast4Input, setCardLast4Input] = useState('');
  const [cardExpiryInput, setCardExpiryInput] = useState('12/29');
  const [cardTokenInput, setCardTokenInput] = useState('');
  const [cardDailyInput, setCardDailyInput] = useState('250000');
  const [cardMonthlyInput, setCardMonthlyInput] = useState('1500000');
  const [cardNotesInput, setCardNotesInput] = useState('');

  // IBAN Admin state
  const [ibansData, setIbansData] = useState<{
    ibans: Record<string, unknown>[];
    ibanHistory: Record<string, unknown>[];
  }>({ ibans: [], ibanHistory: [] });
  const [ibanTargetUserId, setIbanTargetUserId] = useState('');
  const [ibanValueInput, setIbanValueInput] = useState('');
  const [ibanBicInput, setIbanBicInput] = useState('ECOCICIAB');
  const [ibanBankInput, setIbanBankInput] = useState('Ecobank Côte d’Ivoire');
  const [ibanHolderInput, setIbanHolderInput] = useState('');
  const [ibanStatusInput, setIbanStatusInput] = useState<'PENDING_VERIFICATION' | 'VERIFIED' | 'SUSPENDED'>('VERIFIED');
  const [ibanNotesInput, setIbanNotesInput] = useState('');
  const [ibanReasonByRow, setIbanReasonByRow] = useState<Record<string, string>>({});
  const [ibanReassignByRow, setIbanReassignByRow] = useState<Record<string, string>>({});

  // Verify queue state
  const [verifications, setVerifications] = useState<Record<string, unknown>[]>([]);
  const [verifyFilter, setVerifyFilter] = useState<'ALL' | 'EXAMEN_MANUEL' | 'EN_ATTENTE' | 'VERIFIE' | 'REFUSE'>('ALL');
  const [verifyNotes, setVerifyNotes] = useState<Record<string, string>>({});

  // Finance state
  const [financeTab, setFinanceTab] = useState<'wallets' | 'transactions' | 'ledger' | 'adjustments'>('transactions');
  const [financeData, setFinanceData] = useState<{
    wallets: Record<string, unknown>[];
    transactions: Record<string, unknown>[];
    ledgerEntries: Record<string, unknown>[];
    adjustments: Record<string, unknown>[];
  }>({ wallets: [], transactions: [], ledgerEntries: [], adjustments: [] });
  const [adjTargetUserId, setAdjTargetUserId] = useState('');
  const [adjType, setAdjType] = useState<'REFUND' | 'CREDIT_CORRECTION' | 'DEBIT_CORRECTION'>('REFUND');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [financeCenterData, setFinanceCenterData] = useState<FinanceCenterData | null>(null);

  // Config state
  const [sysConfig, setSysConfig] = useState({
    transfer_fee_pct: '1.0',
    pispi_fee_fixed: '150',
    bill_fee_fixed: '100',
    daily_transfer_limit: '200000',
    monthly_transfer_limit: '1000000',
    withdrawal_limit: '500000',
    payment_limit: '500000',
    auto_kyc_max_risk_score: '30',
    services: { transfers: true, pispi: true, bills: true, vault: true, cards: false },
  });
  const [cfgReason, setCfgReason] = useState('');
  const [cfgHistory, setCfgHistory] = useState<Record<string, unknown>[]>([]);

  // Team state
  const [team, setTeam] = useState<Record<string, unknown>[]>([]);
  const [newAdmUsername, setNewAdmUsername] = useState('');
  const [newAdmEmail, setNewAdmEmail] = useState('');
  const [newAdmPhone, setNewAdmPhone] = useState('+225 ');
  const [newAdmFullName, setNewAdmFullName] = useState('');
  const [newAdmPassword, setNewAdmPassword] = useState('');
  const [newAdmRole, setNewAdmRole] = useState<AdminRole>('VERIFICATION_AGENT');
  const [newAdmResp, setNewAdmResp] = useState('');
  const [createdAdminTotp, setCreatedAdminTotp] = useState<{
    username: string;
    role: string;
    totpSecret: string;
    totpUri: string;
  } | null>(null);
  const [selectedAdminActivity, setSelectedAdminActivity] = useState<{
    username: string;
    logs: Record<string, unknown>[];
  } | null>(null);

  // Insurance, Credit & Marketplace Sales Admin state
  const [insuranceData, setInsuranceData] = useState<{
    options: Record<string, unknown>[];
    requests: Record<string, unknown>[];
  }>({ options: [], requests: [] });
  const [insNotes, setInsNotes] = useState<Record<string, string>>({});
  const [newInsFamily, setNewInsFamily] = useState('Assurance accident de route');
  const [newInsSubOption, setNewInsSubOption] = useState('');
  const [newInsTitle, setNewInsTitle] = useState('');
  const [newInsDesc, setNewInsDesc] = useState('');
  const [newInsPremium, setNewInsPremium] = useState('5000');
  const [newInsCoverage, setNewInsCoverage] = useState('500000');

  const [creditsData, setCreditsData] = useState<{
    options: Record<string, unknown>[];
    requests: Record<string, unknown>[];
  }>({ options: [], requests: [] });
  const [credNotes, setCredNotes] = useState<Record<string, string>>({});
  const [credDisburseMap, setCredDisburseMap] = useState<Record<string, boolean>>({});
  const [newCredTitle, setNewCredTitle] = useState('');
  const [newCredMin, setNewCredMin] = useState('5000');
  const [newCredMax, setNewCredMax] = useState('815000');
  const [newCredDuration, setNewCredDuration] = useState('6');
  const [newCredRate, setNewCredRate] = useState('5');
  const [newCredDesc, setNewCredDesc] = useState('');

  const [salesData, setSalesData] = useState<{
    categories: Record<string, unknown>[];
    products: Record<string, unknown>[];
  }>({ categories: [], products: [] });
  const [salesNotes, setSalesNotes] = useState<Record<string, string>>({});
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{ title: string; url: string } | null>(null);

  // Tickets & Security state
  const [tickets, setTickets] = useState<Record<string, unknown>[]>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [sessions, setSessions] = useState<Record<string, unknown>[]>([]);
  const [loginLogs, setLoginLogs] = useState<Record<string, unknown>[]>([]);
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown>[]>([]);

  const hasPerm = useCallback(
    (perm: AdminPermission) => Boolean(admin?.permissions?.includes(perm)),
    [admin]
  );

  const checkBootstrapAndSession = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const status = await adminApiFetch<{ needsBootstrap: boolean; dbDriver: 'postgresql' | 'sqlite_preview' }>(
        '/api/admin/auth/bootstrap-status'
      );
      setNeedsBootstrap(status.needsBootstrap);
      setDbDriver(status.dbDriver);

      if (getAdminSessionToken()) {
        const me = await adminApiFetch<AdminProfile>('/api/admin/auth/me').catch(() => null);
        if (me) setAdmin(me);
        else setAdminSessionToken('');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Impossible de joindre le serveur d’administration.');
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void checkBootstrapAndSession();
  }, [checkBootstrapAndSession]);

  const loadActiveTabData = useCallback(async () => {
    if (!admin) return;
    setGlobalError('');
    try {
      const s = await adminApiFetch<AdminStats>('/api/admin/stats');
      setStats(s);
      setDbDriver(s.dbDriver);

      if (tab === 'users' && hasPerm('ADMIN_VIEW_USERS')) {
        const [uRes, dRes] = await Promise.all([
          adminApiFetch<{ users: Record<string, unknown>[] }>(
            `/api/admin/users?q=${encodeURIComponent(userSearch)}`
          ),
          adminApiFetch<{ deletionRequests: Record<string, unknown>[] }>('/api/admin/deletion-requests'),
        ]);
        setUsers(uRes.users);
        setDeletionRequests(dRes.deletionRequests);
      } else if (tab === 'verify' && hasPerm('ADMIN_VERIFY_KYC')) {
        const vRes = await adminApiFetch<{ verifications: Record<string, unknown>[] }>('/api/admin/verify/queue');
        setVerifications(vRes.verifications);
      } else if (tab === 'insurance' && hasPerm('ADMIN_VERIFY_KYC')) {
        const iRes = await adminApiFetch<{ options: Record<string, unknown>[]; requests: Record<string, unknown>[] }>(
          '/api/admin/insurance/overview'
        );
        setInsuranceData(iRes);
      } else if (tab === 'credits' && hasPerm('ADMIN_VERIFY_KYC')) {
        const cRes = await adminApiFetch<{ options: Record<string, unknown>[]; requests: Record<string, unknown>[] }>(
          '/api/admin/credits/overview'
        );
        setCreditsData(cRes);
      } else if (tab === 'sales' && hasPerm('ADMIN_VERIFY_KYC')) {
        const sRes = await adminApiFetch<{ categories: Record<string, unknown>[]; products: Record<string, unknown>[] }>(
          '/api/admin/sales/overview'
        );
        setSalesData(sRes);
      } else if (tab === 'cards' && hasPerm('ADMIN_MANAGE_CARDS')) {
        const cRes = await adminApiFetch<{ cards: Record<string, unknown>[]; cardTransactions: Record<string, unknown>[] }>(
          '/api/admin/cards'
        );
        setCardsData(cRes);
        if (users.length === 0 && hasPerm('ADMIN_VIEW_USERS')) {
          const uRes = await adminApiFetch<{ users: Record<string, unknown>[] }>('/api/admin/users');
          setUsers(uRes.users);
        }
      } else if (tab === 'ibans' && hasPerm('ADMIN_MANAGE_IBANS')) {
        const iRes = await adminApiFetch<{ ibans: Record<string, unknown>[]; ibanHistory: Record<string, unknown>[] }>(
          '/api/admin/ibans'
        );
        setIbansData(iRes);
        if (users.length === 0 && hasPerm('ADMIN_VIEW_USERS')) {
          const uRes = await adminApiFetch<{ users: Record<string, unknown>[] }>('/api/admin/users');
          setUsers(uRes.users);
        }
      } else if (tab === 'finance_center' && hasPerm('ADMIN_FINANCE_VIEW')) {
        const fcRes = await adminApiFetch<FinanceCenterData>('/api/admin/finance-center/overview');
        setFinanceCenterData(fcRes);
      } else if (tab === 'finance' && hasPerm('ADMIN_FINANCE_VIEW')) {
        const fRes = await adminApiFetch<{
          wallets: Record<string, unknown>[];
          transactions: Record<string, unknown>[];
          ledgerEntries: Record<string, unknown>[];
          adjustments: Record<string, unknown>[];
        }>('/api/admin/finance/overview');
        setFinanceData(fRes);
        if (users.length === 0 && hasPerm('ADMIN_VIEW_USERS')) {
          const uRes = await adminApiFetch<{ users: Record<string, unknown>[] }>('/api/admin/users');
          setUsers(uRes.users);
        }
      } else if (tab === 'config' && hasPerm('ADMIN_FINANCE_VIEW')) {
        const cRes = await adminApiFetch<{ config: Record<string, unknown> | null; history: Record<string, unknown>[] }>(
          '/api/admin/config'
        );
        if (cRes.config) {
          let parsedServices = { transfers: true, pispi: true, bills: true, vault: true, cards: false };
          try {
            parsedServices = JSON.parse(String(cRes.config.service_status_json || '{}'));
          } catch {
            // keep defaults
          }
          setSysConfig({
            transfer_fee_pct: String(cRes.config.transfer_fee_pct ?? 1.0),
            pispi_fee_fixed: String(cRes.config.pispi_fee_fixed ?? 150),
            bill_fee_fixed: String(cRes.config.bill_fee_fixed ?? 100),
            daily_transfer_limit: String(cRes.config.daily_transfer_limit ?? 200000),
            monthly_transfer_limit: String(cRes.config.monthly_transfer_limit ?? 1000000),
            withdrawal_limit: String(cRes.config.withdrawal_limit ?? 500000),
            payment_limit: String(cRes.config.payment_limit ?? 500000),
            auto_kyc_max_risk_score: String(cRes.config.auto_kyc_max_risk_score ?? 30),
            services: {
              transfers: parsedServices.transfers !== false,
              pispi: parsedServices.pispi !== false,
              bills: parsedServices.bills !== false,
              vault: parsedServices.vault !== false,
              cards: Boolean(parsedServices.cards),
            },
          });
        }
        setCfgHistory(cRes.history);
      } else if (tab === 'team' && hasPerm('ADMIN_MANAGE_TEAM')) {
        const tRes = await adminApiFetch<{ team: Record<string, unknown>[] }>('/api/admin/team');
        setTeam(tRes.team);
      } else if (tab === 'tickets' && hasPerm('ADMIN_TICKETS')) {
        const tkRes = await adminApiFetch<{ tickets: Record<string, unknown>[] }>('/api/admin/tickets');
        setTickets(tkRes.tickets);
      } else if (tab === 'security') {
        const sessRes = await adminApiFetch<{ sessions: Record<string, unknown>[] }>('/api/admin/auth/sessions');
        setSessions(sessRes.sessions);
        if (hasPerm('ADMIN_AUDIT_LOGS')) {
          const [llRes, alRes] = await Promise.all([
            adminApiFetch<{ loginLogs: Record<string, unknown>[] }>('/api/admin/auth/login-logs'),
            adminApiFetch<{ auditLogs: Record<string, unknown>[] }>('/api/admin/audit-logs'),
          ]);
          setLoginLogs(llRes.loginLogs);
          setAuditLogs(alRes.auditLogs);
        }
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur chargement console.');
    }
  }, [admin, tab, hasPerm, userSearch, users.length]);

  useEffect(() => {
    if (admin) {
      void loadActiveTabData();
    }
  }, [admin, tab, loadActiveTabData]);

  const showNotice = (msg: string) => {
    setGlobalNotice(msg);
    setTimeout(() => setGlobalNotice(''), 4000);
  };

  /* ===================== AUTH HANDLERS ===================== */
  const handleBootstrapInit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await adminApiFetch<{ challengeToken: string; totpSecret: string; totpUri: string }>(
        '/api/admin/auth/bootstrap/init',
        {
          method: 'POST',
          body: JSON.stringify({
            username: bsUsername,
            email: bsEmail,
            phone: bsPhone,
            fullName: bsFullName,
            password: bsPassword,
          }),
        }
      );
      setBsChallenge(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur initialisation.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleBootstrapConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bsChallenge) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await adminApiFetch<{ sessionToken: string; admin: AdminProfile }>(
        '/api/admin/auth/bootstrap/confirm',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeToken: bsChallenge.challengeToken,
            totpCode: bsTotp,
          }),
        }
      );
      setAdminSessionToken(res.sessionToken);
      setAdmin(res.admin);
      setNeedsBootstrap(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Code 2FA invalide.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await adminApiFetch<{ sessionToken: string; admin: AdminProfile }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            identifier: loginId,
            password: loginPwd,
            totpCode: loginTotp,
          }),
        }
      );
      setAdminSessionToken(res.sessionToken);
      setAdmin(res.admin);
      setLoginPwd('');
      setLoginTotp('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Échec authentification.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setFpSuccess('');
    setAuthLoading(true);
    try {
      await adminApiFetch('/api/admin/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: fpIdentifier,
          totpCode: fpTotp,
          newPassword: fpNewPwd,
        }),
      });
      setFpSuccess('Mot de passe administrateur réinitialisé avec succès via 2FA. Connectez-vous maintenant.');
      setLoginId(fpIdentifier);
      setFpTotp('');
      setFpNewPwd('');
      setTimeout(() => {
        setAdminForgotMode(false);
      }, 1500);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Réinitialisation impossible.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    await adminApiFetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    setAdminSessionToken('');
    setAdmin(null);
  };

  /* ===================== ACTION HANDLERS ===================== */
  const handleInspectUser = async (userId: string) => {
    try {
      const detail = await adminApiFetch<typeof selectedUserDetail>(`/api/admin/users/${userId}`);
      setSelectedUserDetail(detail);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur consultation dossier.');
    }
  };

  const handleUserAction = async (userId: string, action: 'VALIDATE' | 'SUSPEND' | 'REACTIVATE' | 'LOCK_TEMP' | 'EXAMINE') => {
    try {
      await adminApiFetch(`/api/admin/users/${userId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: userActionReason || `Action ${action}` }),
      });
      setUserActionReason('');
      showNotice(`Action ${action} appliquée et journalisée.`);
      await handleInspectUser(userId);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur action utilisateur.');
    }
  };

  const handleProcessDeletion = async (reqId: string, decision: 'APPROVED_ANONYMIZED' | 'REJECTED_RETENTION') => {
    try {
      await adminApiFetch(`/api/admin/deletion-requests/${reqId}/process`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes:
            decision === 'APPROVED_ANONYMIZED'
              ? 'Données personnelles anonymisées — écritures comptables conservées (BCEAO 10 ans).'
              : 'Demande rejetée pour obligation réglementaire en cours.',
        }),
      });
      showNotice('Demande de suppression traitée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur traitement suppression.');
    }
  };

  const handleVerifyDecision = async (verId: string, decision: 'VERIFIE' | 'REFUSE' | 'EXAMEN_MANUEL') => {
    try {
      await adminApiFetch(`/api/admin/verify/${verId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: verifyNotes[verId] || '' }),
      });
      showNotice(`Décision RAHIM VERIFY (${decision}) enregistrée.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur décision KYC.');
    }
  };

  const handleFlagTx = async (txId: string, currentlyFlagged: boolean) => {
    try {
      await adminApiFetch(`/api/admin/finance/transactions/${txId}/flag`, {
        method: 'POST',
        body: JSON.stringify({
          flagged: !currentlyFlagged,
          reason: !currentlyFlagged ? 'Signalement LBC/FT par contrôle financier' : 'Revue LBC/FT levée',
        }),
      });
      showNotice(!currentlyFlagged ? 'Transaction marquée suspecte (LBC/FT).' : 'Signalement levé.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur marquage LBC.');
    }
  };

  const handleRequestAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      const res = await adminApiFetch<{ reference: string }>('/api/admin/finance/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: adjTargetUserId,
          adjustmentType: adjType,
          amount: Number(adjAmount),
          reason: adjReason,
        }),
      });
      setAdjAmount('');
      setAdjReason('');
      showNotice(`Demande ${res.reference} créée — en attente d’approbation par un second administrateur.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur création ajustement.');
    }
  };

  const handleResolveAdjustment = async (adjId: string, approve: boolean) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/finance/adjustments/${adjId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      showNotice(approve ? 'Ajustement approuvé et inscrit en partie double.' : 'Ajustement rejeté.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur validation double contrôle.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      await adminApiFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          transfer_fee_pct: Number(sysConfig.transfer_fee_pct),
          pispi_fee_fixed: Number(sysConfig.pispi_fee_fixed),
          bill_fee_fixed: Number(sysConfig.bill_fee_fixed),
          daily_transfer_limit: Number(sysConfig.daily_transfer_limit),
          monthly_transfer_limit: Number(sysConfig.monthly_transfer_limit),
          withdrawal_limit: Number(sysConfig.withdrawal_limit),
          payment_limit: Number(sysConfig.payment_limit),
          auto_kyc_max_risk_score: Number(sysConfig.auto_kyc_max_risk_score),
          services: sysConfig.services,
          reason: cfgReason.trim() || 'Mise à jour tarifaire et plafonds',
        }),
      });
      setCfgReason('');
      showNotice('Configuration plateforme mise à jour et auditée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur sauvegarde configuration.');
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      const res = await adminApiFetch<{
        username: string;
        role: string;
        totpSecret: string;
        totpUri: string;
      }>('/api/admin/team', {
        method: 'POST',
        body: JSON.stringify({
          username: newAdmUsername,
          email: newAdmEmail,
          phone: newAdmPhone,
          fullName: newAdmFullName,
          password: newAdmPassword,
          role: newAdmRole,
          responsibilities: newAdmResp,
        }),
      });
      setCreatedAdminTotp(res);
      setNewAdmUsername('');
      setNewAdmEmail('');
      setNewAdmPhone('+225 ');
      setNewAdmFullName('');
      setNewAdmPassword('');
      setNewAdmResp('');
      showNotice(`Administrateur ${res.username} créé.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur création administrateur.');
    }
  };

  const handleUpdateAdmin = async (id: string, patch: { role?: AdminRole; status?: 'ACTIVE' | 'SUSPENDED' | 'REVOKED' }) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/team/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showNotice('Statut ou rôle administrateur mis à jour.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur modification administrateur.');
    }
  };

  const handleReviewInsurance = async (reqId: string, status: 'VALIDE' | 'EN_EXAMEN' | 'REFUSE') => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/insurance/requests/${reqId}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, adminNotes: insNotes[reqId] || '' }),
      });
      showNotice(`Demande d’assurance marquée ${status}.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur décision assurance.');
    }
  };

  const handleCreateInsuranceOption = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      await adminApiFetch('/api/admin/insurance/options', {
        method: 'POST',
        body: JSON.stringify({
          family: newInsFamily,
          subOption: newInsSubOption,
          title: newInsTitle,
          description: newInsDesc,
          monthlyPremium: Number(newInsPremium),
          coverageAmount: Number(newInsCoverage),
        }),
      });
      setNewInsSubOption('');
      setNewInsTitle('');
      setNewInsDesc('');
      showNotice('Nouvelle formule d’assurance ajoutée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur ajout option assurance.');
    }
  };

  const handleDeleteInsuranceOption = async (optId: string) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/insurance/options/${optId}`, { method: 'DELETE' });
      showNotice('Formule d’assurance supprimée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur suppression formule assurance.');
    }
  };

  const handleReviewCredit = async (reqId: string, status: 'VALIDE' | 'EN_EXAMEN' | 'REFUSE') => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/credits/requests/${reqId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          adminNotes: credNotes[reqId] || '',
          disburseToWallet: status === 'VALIDE' ? Boolean(credDisburseMap[reqId]) : false,
        }),
      });
      showNotice(`Dossier crédit marqué ${status}.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur décision crédit.');
    }
  };

  const handleCreateCreditOption = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      await adminApiFetch('/api/admin/credits/options', {
        method: 'POST',
        body: JSON.stringify({
          title: newCredTitle,
          minAmount: Number(newCredMin),
          maxAmount: Number(newCredMax),
          durationMonths: Number(newCredDuration),
          interestRatePct: Number(newCredRate),
          description: newCredDesc,
        }),
      });
      setNewCredTitle('');
      setNewCredDesc('');
      showNotice('Nouvelle formule de crédit ajoutée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur ajout formule crédit.');
    }
  };

  const handleDeleteCreditOption = async (optId: string) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/credits/options/${optId}`, { method: 'DELETE' });
      showNotice('Formule de crédit supprimée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur suppression formule crédit.');
    }
  };

  const handleReviewProduct = async (prodId: string, status: 'VALIDE' | 'REFUSE') => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/sales/products/${prodId}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, adminNotes: salesNotes[prodId] || '' }),
      });
      showNotice(`Annonce produit marquée ${status}.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur validation produit.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      await adminApiFetch('/api/admin/sales/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName, description: newCatDesc }),
      });
      setNewCatName('');
      setNewCatDesc('');
      showNotice('Catégorie ajoutée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur création catégorie.');
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/sales/categories/${catId}`, { method: 'DELETE' });
      showNotice('Catégorie supprimée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur suppression catégorie.');
    }
  };

  const handleCreateUserByAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      const res = await adminApiFetch<{ rahimId: string }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newUsrEmail,
          phone: newUsrPhone,
          firstName: newUsrFirstName || 'Client',
          lastName: newUsrLastName || 'RAHIM',
          city: newUsrCity || 'Abidjan',
          password: newUsrPassword || 'Rahim1234!',
        }),
      });
      setNewUsrEmail('');
      setNewUsrPhone('+225 07 ');
      setNewUsrFirstName('');
      setNewUsrLastName('');
      setShowAddUserModal(false);
      showNotice(`Utilisateur ${res.rahimId} créé avec succès.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur création utilisateur.');
    }
  };

  const handleViewAdminActivity = async (id: string, username: string) => {
    try {
      const res = await adminApiFetch<{ activity: Record<string, unknown>[] }>(`/api/admin/team/${id}/activity`);
      setSelectedAdminActivity({ username, logs: res.activity });
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur chargement activité.');
    }
  };

  const handleUpdateTicket = async (id: string, status: string) => {
    try {
      await adminApiFetch(`/api/admin/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminResponse: ticketReplies[id] || '' }),
      });
      showNotice(`Réclamation mise à jour (${status}).`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur mise à jour ticket.');
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await adminApiFetch(`/api/admin/auth/sessions/${sessionId}/revoke`, { method: 'POST' });
      showNotice('Session révoquée.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur révocation session.');
    }
  };

  const handleExportSnapshot = async () => {
    try {
      const snap = await adminApiFetch<Record<string, unknown>>('/api/admin/backup/snapshot');
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rahim-money-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice('Sauvegarde JSON exportée et auditée.');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur export sauvegarde.');
    }
  };

  const handleAssignCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      await adminApiFetch('/api/admin/cards/assign', {
        method: 'POST',
        body: JSON.stringify({
          userId: cardTargetUserId,
          cardId: cardAssignRequestId || undefined,
          cardType: cardTypeInput,
          partnerBank: cardBankInput,
          last4: cardLast4Input,
          expiryLabel: cardExpiryInput,
          issuerCardToken: cardTokenInput,
          dailyLimit: Number(cardDailyInput),
          monthlyLimit: Number(cardMonthlyInput),
          notes: cardNotesInput,
        }),
      });
      setCardAssignRequestId('');
      setCardLast4Input('');
      setCardTokenInput('');
      setCardNotesInput('');
      showNotice('Carte tokenisée attribuée et activée avec notification client.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur attribution carte.');
    }
  };

  const handleAdminCardPatch = async (
    cardId: string,
    patch: { status?: string; isFrozen?: boolean; dailyLimit?: number; monthlyLimit?: number; reason: string }
  ) => {
    setGlobalError('');
    try {
      await adminApiFetch(`/api/admin/cards/${cardId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showNotice('Statut ou contrôles de la carte mis à jour.');
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur mise à jour carte.');
    }
  };

  const handleAssignIban = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    try {
      const res = await adminApiFetch<{ iban: string }>('/api/admin/ibans', {
        method: 'POST',
        body: JSON.stringify({
          userId: ibanTargetUserId,
          iban: ibanValueInput,
          bic: ibanBicInput,
          bankName: ibanBankInput,
          accountHolder: ibanHolderInput,
          status: ibanStatusInput,
          notes: ibanNotesInput,
        }),
      });
      setIbanValueInput('');
      setIbanHolderInput('');
      setIbanNotesInput('');
      showNotice(`IBAN ${res.iban} associé et journalisé.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur attribution IBAN.');
    }
  };

  const handlePatchIban = async (ibanId: string, status: 'VERIFIED' | 'PENDING_VERIFICATION' | 'SUSPENDED') => {
    setGlobalError('');
    const reason = (ibanReasonByRow[ibanId] || '').trim();
    if (reason.length < 4) {
      setGlobalError('Saisissez un motif de 4+ caractères avant de modifier un IBAN.');
      return;
    }
    try {
      await adminApiFetch(`/api/admin/ibans/${ibanId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          iban: ibanReassignByRow[ibanId]?.trim() || undefined,
          reason,
        }),
      });
      setIbanReasonByRow((p) => ({ ...p, [ibanId]: '' }));
      setIbanReassignByRow((p) => ({ ...p, [ibanId]: '' }));
      showNotice(`IBAN mis à jour (${status}) avec historique d’audit.`);
      await loadActiveTabData();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Erreur modification IBAN.');
    }
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: <Activity className="w-4 h-4" />, visible: true },
    { id: 'users', label: 'Utilisateurs', icon: <Users className="w-4 h-4" />, visible: hasPerm('ADMIN_VIEW_USERS') },
    { id: 'verify', label: 'RAHIM VERIFY', icon: <UserCheck className="w-4 h-4" />, visible: hasPerm('ADMIN_VERIFY_KYC') },
    { id: 'insurance', label: 'Assurances', icon: <Shield className="w-4 h-4" />, visible: hasPerm('ADMIN_VERIFY_KYC') },
    { id: 'credits', label: 'Crédits', icon: <Banknote className="w-4 h-4" />, visible: hasPerm('ADMIN_VERIFY_KYC') },
    { id: 'sales', label: 'Vente & Produits', icon: <ShoppingBag className="w-4 h-4" />, visible: hasPerm('ADMIN_VERIFY_KYC') },
    { id: 'cards', label: 'Cartes', icon: <CreditCard className="w-4 h-4" />, visible: hasPerm('ADMIN_MANAGE_CARDS') },
    { id: 'ibans', label: 'IBAN', icon: <Landmark className="w-4 h-4" />, visible: hasPerm('ADMIN_MANAGE_IBANS') },
    { id: 'finance_center', label: 'Centre Financier', icon: <Wallet className="w-4 h-4" />, visible: hasPerm('ADMIN_FINANCE_VIEW') },
    { id: 'finance', label: 'Grand Livre', icon: <BookOpen className="w-4 h-4" />, visible: hasPerm('ADMIN_FINANCE_VIEW') },
    { id: 'config', label: 'Tarifs & Limites', icon: <Sliders className="w-4 h-4" />, visible: hasPerm('ADMIN_CONFIG_EDIT') },
    { id: 'team', label: 'Administrateurs', icon: <ShieldCheck className="w-4 h-4" />, visible: hasPerm('ADMIN_MANAGE_TEAM') },
    { id: 'tickets', label: 'Réclamations', icon: <TicketCheck className="w-4 h-4" />, visible: hasPerm('ADMIN_TICKETS') },
    { id: 'security', label: 'Sécurité & Audit', icon: <Lock className="w-4 h-4" />, visible: true },
  ];

  const roleLabels: Record<AdminRole, string> = {
    SUPER_ADMIN: 'SUPER ADMINISTRATEUR',
    ADMIN: 'ADMINISTRATEUR',
    VERIFICATION_AGENT: 'AGENT DE VÉRIFICATION',
    SUPPORT_AGENT: 'AGENT SUPPORT',
  };

  /* ===================== HEADER SHELL ===================== */
  const renderTopHeader = () => (
    <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-[#07142E] text-white border-b border-slate-800 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <RahimLogo size={28} />
        <div className="hidden sm:block pl-3 border-l border-white/15">
          <p className="text-xs font-bold tracking-wide text-white">PORTAIL D’ADMINISTRATION INTERNE</p>
          <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
            <Database className="w-3 h-3 text-[#60A5FA]" />
            <span>
              {dbDriver === 'postgresql'
                ? 'PostgreSQL Externe connecté (DATABASE_URL)'
                : 'Base SQL Serveur interne (aperçu pré-production)'}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onExitAdmin}
          className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Espace client</span>
        </button>
        <button
          type="button"
          onClick={onToggleDark}
          aria-label="Basculer thème"
          className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        {admin && (
          <button
            type="button"
            onClick={() => void handleAdminLogout()}
            className="min-h-[38px] px-3 rounded-xl bg-red-600/90 hover:bg-red-600 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        )}
      </div>
    </header>
  );

  if (checkingStatus) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] flex flex-col">
        {renderTopHeader()}
        <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-500">
          Vérification de l’architecture de sécurité administrateur...
        </div>
      </div>
    );
  }

  /* ===================== GATE: BOOTSTRAP OR LOGIN ===================== */
  if (!admin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] flex flex-col">
        {renderTopHeader()}
        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-lg w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-9 space-y-6">
            {needsBootstrap ? (
              !bsChallenge ? (
                <>
                  <div className="space-y-2">
                    <p className="text-xs font-bold tracking-wider text-[#0057FF] dark:text-[#60A5FA]">
                      CONFIGURATION INITIALE SÉCURISÉE
                    </p>
                    <h1 className="font-display text-2xl font-extrabold text-[#07142E] dark:text-white">
                      Créer le Premier Super Administrateur
                    </h1>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Aucun compte Super Administrateur n’existe encore dans la base. Cette procédure ne s’exécute qu’une seule fois et impose une authentification à deux facteurs (2FA TOTP).
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleBootstrapInit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nom complet du dirigeant
                      </label>
                      <input
                        type="text"
                        required
                        value={bsFullName}
                        onChange={(e) => setBsFullName(e.target.value)}
                        placeholder="Ex. Rahim Diallo"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Identifiant admin
                        </label>
                        <input
                          type="text"
                          required
                          value={bsUsername}
                          onChange={(e) => setBsUsername(e.target.value)}
                          placeholder="rahim.super"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm text-[#07142E] dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          E-mail professionnel
                        </label>
                        <input
                          type="email"
                          required
                          value={bsEmail}
                          onChange={(e) => setBsEmail(e.target.value)}
                          placeholder="direction@rahimmoney.ci"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Téléphone administrateur (connexion rapide + Google Auth 2FA)
                      </label>
                      <input
                        type="tel"
                        required
                        value={bsPhone}
                        onChange={(e) => setBsPhone(e.target.value)}
                        placeholder="+225 07 XX XX XX XX"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-sm text-[#07142E] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Mot de passe fort (10 caractères min.)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={10}
                        value={bsPassword}
                        onChange={(e) => setBsPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
                    >
                      {authLoading ? 'Génération 2FA...' : 'Générer la clé 2FA et continuer'}
                    </button>
                  </form>
                </>
              ) : (
                <form onSubmit={handleBootstrapConfirm} className="space-y-5">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[#0057FF]">ÉTAPE 2/2 · ENRÔLEMENT 2FA TOTP</p>
                    <h2 className="font-display text-xl font-bold text-[#07142E] dark:text-white">
                      Scannez votre clé d’authentification
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Utilisez Google Authenticator, Authy ou FreeOTP puis saisissez le code à 6 chiffres pour verrouiller le compte Super Administrateur.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                      {authError}
                    </div>
                  )}

                  <div className="flex flex-col items-center gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <QrCodeSvg value={bsChallenge.totpUri} size={170} label={bsUsername} />
                    <div className="text-center space-y-1">
                      <p className="text-[11px] text-slate-500">Clé secrète manuelle (Base32) :</p>
                      <p className="font-mono text-xs font-bold text-[#07142E] dark:text-white select-all break-all">
                        {bsChallenge.totpSecret}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Code 2FA à 6 chiffres
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={bsTotp}
                      onChange={(e) => setBsTotp(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-lg tracking-widest text-center text-[#07142E] dark:text-white tabular-nums"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading || bsTotp.length !== 6}
                    className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {authLoading ? 'Activation...' : 'Activer le Super Administrateur'}
                  </button>
                </form>
              )
            ) : adminForgotMode ? (
              <>
                <div className="space-y-1.5">
                  <p className="text-xs font-bold tracking-wider text-[#0057FF] dark:text-[#60A5FA]">
                    RÉCUPÉRATION ADMINISTRATEUR 2FA
                  </p>
                  <h1 className="font-display text-2xl font-extrabold text-[#07142E] dark:text-white">
                    Mot de passe administrateur oublié
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Réinitialisez votre mot de passe à l’aide de votre téléphone/identifiant et du code à 6 chiffres Google Authenticator 2FA.
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    {authError}
                  </div>
                )}
                {fpSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
                    {fpSuccess}
                  </div>
                )}

                <form onSubmit={handleAdminForgotPassword} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Téléphone, identifiant ou e-mail administrateur
                    </label>
                    <input
                      type="text"
                      required
                      value={fpIdentifier}
                      onChange={(e) => setFpIdentifier(e.target.value)}
                      placeholder="+225 07... ou rahim.super"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Code Google Authenticator 2FA (6 chiffres)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={fpTotp}
                      onChange={(e) => setFpTotp(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-base tracking-widest text-[#07142E] dark:text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Nouveau mot de passe (10 caractères min.)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={fpNewPwd}
                      onChange={(e) => setFpNewPwd(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading || fpTotp.length !== 6}
                    className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {authLoading ? 'Validation 2FA...' : 'Réinitialiser le mot de passe'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminForgotMode(false);
                      setAuthError('');
                    }}
                    className="w-full text-xs text-slate-500 hover:text-[#0057FF] font-semibold"
                  >
                    Retour à la connexion administrateur
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <p className="text-xs font-bold tracking-wider text-[#0057FF] dark:text-[#60A5FA]">
                    ACCÈS ADMINISTRATEUR SÉCURISÉ
                  </p>
                  <h1 className="font-display text-2xl font-extrabold text-[#07142E] dark:text-white">
                    Connexion Console RAHIM MONEY
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Connectez-vous par numéro de téléphone, identifiant ou e-mail + mot de passe + code Google Authenticator 2FA.
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleAdminLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Téléphone, identifiant ou e-mail administrateur
                    </label>
                    <input
                      type="text"
                      required
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      placeholder="+225 07..., rahim.super ou email"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Mot de passe
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPwd}
                      onChange={(e) => setLoginPwd(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Code Google Authenticator 2FA (6 chiffres)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={loginTotp}
                      onChange={(e) => setLoginTotp(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-base tracking-widest text-[#07142E] dark:text-white tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full min-h-[46px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
                  >
                    {authLoading ? 'Vérification...' : 'Ouvrir le portail d’administration'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminForgotMode(true);
                      setAuthError('');
                      setFpSuccess('');
                    }}
                    className="w-full text-xs font-semibold text-[#0057FF] dark:text-[#60A5FA] hover:underline pt-1"
                  >
                    Mot de passe oublié ? (Récupération via 2FA)
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  /* ===================== AUTHENTICATED ADMIN CONSOLE ===================== */
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] text-[#07142E] dark:text-slate-100 flex flex-col">
      {renderTopHeader()}

      <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto">
        {/* Sidebar Navigation */}
        <aside className="lg:w-64 shrink-0 bg-white dark:bg-[#0B1730] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="text-xs font-bold text-[#07142E] dark:text-white truncate">{admin.fullName}</p>
            <p className="text-[11px] font-mono text-slate-500 truncate">@{admin.username}</p>
            <p className="text-[10px] font-bold text-[#0057FF] dark:text-[#60A5FA]">
              {roleLabels[admin.role]}
            </p>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems
              .filter((n) => n.visible)
              .map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#0057FF] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-7 space-y-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#07142E] dark:text-white">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
            <button
              type="button"
              onClick={() => void loadActiveTabData()}
              className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualiser
            </button>
          </div>

          {globalNotice && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {globalNotice}
            </div>
          )}
          {globalError && (
            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
              {globalError}
            </div>
          )}

          {/* TAB: DASHBOARD */}
          {tab === 'dashboard' && stats && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs text-slate-500">Utilisateurs totaux</p>
                  <p className="font-mono text-2xl font-extrabold tabular-nums">{stats.totalUsers}</p>
                  <p className="text-[11px] text-[#0057FF] tabular-nums">+{stats.newUsers7d} sur 7 jours</p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs text-slate-500">Comptes vérifiés (KYC)</p>
                  <p className="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums">{stats.verifiedUsers}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {stats.manualReviewUsers} en examen manuel · {stats.pendingUsers} en attente
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs text-slate-500">Volume des opérations</p>
                  <p className="font-mono text-xl font-extrabold tabular-nums">{formatFCFA(stats.totalVolumeXof)}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">{stats.totalTransactions} opérations</p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs text-slate-500">Alertes & Conformité</p>
                  <p className="font-mono text-2xl font-extrabold text-amber-600 tabular-nums">
                    {stats.suspiciousTransactions + stats.failedTransactions}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {stats.suspiciousTransactions} LBC · {stats.suspendedUsers} suspendus
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-slate-500">ÉQUILIBRE COMPTABLE (PARTIE DOUBLE)</p>
                  <div className="flex items-center gap-2">
                    {stats.ledgerBalanced ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-600" />
                    )}
                    <span className="font-display text-base font-bold">
                      {stats.ledgerBalanced ? 'Grand Livre Équilibré (Débits = Crédits)' : 'Écart comptable détecté'}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    Débits : {formatFCFA(stats.ledgerDebits)} · Crédits : {formatFCFA(stats.ledgerCredits)}
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-slate-500">FILES D’ATTENTE OPÉRATIONNELLES</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Réclamations clients ouvertes : <strong>{stats.pendingTickets}</strong>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Dépôts OM/Wave : <strong>{stats.pendingDeposits ?? 0}</strong> · Retraits : <strong>{stats.pendingWithdrawals ?? 0}</strong>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Assurances : <strong>{stats.pendingInsuranceRequests ?? 0}</strong> · Crédits :{' '}
                    <strong>{stats.pendingCreditRequests ?? 0}</strong> · Produits Vente :{' '}
                    <strong>{stats.pendingSalesProducts ?? 0}</strong>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Ajustements 2e approbation : <strong>{(stats.pendingAdjustments || 0) + (stats.pendingBalanceOps || 0)}</strong>
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-[#07142E] text-white rounded-2xl border border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-[#60A5FA]">HÉBERGEMENT DES DONNÉES</p>
                  <p className="text-sm font-bold">
                    {stats.dbDriver === 'postgresql'
                      ? 'PostgreSQL Externe actif'
                      : 'SQL Serveur interne (aperçu)'}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Toutes les actions d’administration s’effectuent ici sans recourir à une console externe.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB: USERS */}
          {tab === 'users' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadActiveTabData();
                  }}
                  className="flex gap-2 flex-1"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Rechercher par nom, téléphone (+225...), e-mail ou identifiant RM-CI-..."
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1730] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                  >
                    Rechercher
                  </button>
                </form>
                {hasPerm('ADMIN_MANAGE_USERS') && (
                  <button
                    type="button"
                    onClick={() => setShowAddUserModal((s) => !s)}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{showAddUserModal ? 'Fermer formulaire' : 'Ajouter un utilisateur'}</span>
                  </button>
                )}
              </div>

              {showAddUserModal && hasPerm('ADMIN_MANAGE_USERS') && (
                <form
                  onSubmit={handleCreateUserByAdmin}
                  className="bg-white dark:bg-[#0B1730] border border-emerald-300 dark:border-emerald-800 rounded-2xl p-6 space-y-4"
                >
                  <h3 className="font-display text-base font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    Créer un nouveau compte utilisateur
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Prénom</label>
                      <input
                        type="text"
                        required
                        value={newUsrFirstName}
                        onChange={(e) => setNewUsrFirstName(e.target.value)}
                        placeholder="Awa"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Nom</label>
                      <input
                        type="text"
                        required
                        value={newUsrLastName}
                        onChange={(e) => setNewUsrLastName(e.target.value)}
                        placeholder="Kouassi"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">E-mail</label>
                      <input
                        type="email"
                        required
                        value={newUsrEmail}
                        onChange={(e) => setNewUsrEmail(e.target.value)}
                        placeholder="client@rahimmoney.ci"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Téléphone (+225)</label>
                      <input
                        type="tel"
                        required
                        value={newUsrPhone}
                        onChange={(e) => setNewUsrPhone(e.target.value)}
                        placeholder="+225 07 00 00 00 00"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Ville</label>
                      <input
                        type="text"
                        required
                        value={newUsrCity}
                        onChange={(e) => setNewUsrCity(e.target.value)}
                        placeholder="Abidjan"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Mot de passe temporaire</label>
                      <input
                        type="text"
                        required
                        value={newUsrPassword}
                        onChange={(e) => setNewUsrPassword(e.target.value)}
                        placeholder="Rahim1234!"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                  >
                    Confirmer la création du compte utilisateur
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold">Comptes enregistrés ({users.length})</h2>
                    {!hasPerm('ADMIN_VIEW_PII') && (
                      <span className="text-[11px] text-amber-600 font-semibold">
                        Mode Support : données personnelles masquées
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                    {users.length === 0 ? (
                      <p className="p-6 text-xs text-slate-500 text-center">
                        Aucun utilisateur trouvé. Les nouveaux clients inscrits apparaissent automatiquement ici.
                      </p>
                    ) : (
                      users.map((u) => (
                        <button
                          key={String(u.id)}
                          type="button"
                          onClick={() => void handleInspectUser(String(u.id))}
                          className="w-full p-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-bold truncate">
                              {String(u.first_name)} {String(u.last_name)} ·{' '}
                              <span className="font-mono text-xs text-[#0057FF]">{String(u.rahim_id)}</span>
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {String(u.phone || '—')} · {String(u.email || '—')}
                            </p>
                          </div>
                          <div className="text-right shrink-0 space-y-0.5">
                            <p className="font-mono text-xs font-bold tabular-nums">
                              {formatFCFA(Number(u.available_balance || 0))}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">
                              KYC: {String(u.kyc_status)} · {String(u.account_status)}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                  {!selectedUserDetail ? (
                    <p className="text-xs text-slate-500 py-10 text-center">
                      Sélectionnez un compte à gauche pour consulter le dossier complet, les appareils et appliquer une action.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <p className="font-mono text-xs font-bold text-[#0057FF]">
                          {String(selectedUserDetail.user.rahim_id)}
                        </p>
                        <h3 className="font-display text-lg font-bold">
                          {String(selectedUserDetail.user.first_name)} {String(selectedUserDetail.user.last_name)}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Tél : {String(selectedUserDetail.user.phone || '—')} · E-mail :{' '}
                          {String(selectedUserDetail.user.email || '—')}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Inscrit : {String(selectedUserDetail.user.created_at).slice(0, 10)} · Dernière connexion :{' '}
                          {String(selectedUserDetail.user.last_login_at || '—').slice(0, 16)}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                          <p className="text-slate-500">Solde disponible</p>
                          <p className="font-mono font-bold tabular-nums">
                            {formatFCFA(Number(selectedUserDetail.wallet?.available_balance || 0))}
                          </p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">
                          <p className="text-slate-500">Solde Coffre</p>
                          <p className="font-mono font-bold tabular-nums">
                            {formatFCFA(Number(selectedUserDetail.wallet?.vault_balance || 0))}
                          </p>
                        </div>
                      </div>

                      <div className="text-xs space-y-1">
                        <p>
                          Statut KYC : <strong>{String(selectedUserDetail.user.kyc_status)}</strong> · Compte :{' '}
                          <strong>{String(selectedUserDetail.user.account_status)}</strong>
                        </p>
                        <p>
                          Appareils connectés : <strong>{selectedUserDetail.devices.length}</strong> · Transactions :{' '}
                          <strong>{selectedUserDetail.transactions.length}</strong> · Cartes :{' '}
                          <strong>{selectedUserDetail.cards?.length ?? 0}</strong>
                        </p>
                        <p>
                          IBAN attribué :{' '}
                          <strong className="font-mono">
                            {selectedUserDetail.iban ? String(selectedUserDetail.iban.iban) : 'Aucun IBAN attribué'}
                          </strong>
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {hasPerm('ADMIN_MANAGE_CARDS') && (
                            <button
                              type="button"
                              onClick={() => {
                                setCardTargetUserId(String(selectedUserDetail.user.id));
                                setTab('cards');
                              }}
                              className="min-h-[30px] px-2.5 rounded-lg bg-[#0057FF]/10 text-[#0057FF] font-semibold"
                            >
                              Gérer cartes
                            </button>
                          )}
                          {hasPerm('ADMIN_MANAGE_IBANS') && (
                            <button
                              type="button"
                              onClick={() => {
                                setIbanTargetUserId(String(selectedUserDetail.user.id));
                                setIbanHolderInput(
                                  `${String(selectedUserDetail.user.first_name)} ${String(selectedUserDetail.user.last_name)}`.trim()
                                );
                                setTab('ibans');
                              }}
                              className="min-h-[30px] px-2.5 rounded-lg bg-[#0057FF]/10 text-[#0057FF] font-semibold"
                            >
                              Gérer IBAN
                            </button>
                          )}
                        </div>
                      </div>

                      {hasPerm('ADMIN_MANAGE_USERS') && (
                        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <input
                            type="text"
                            value={userActionReason}
                            onChange={(e) => setUserActionReason(e.target.value)}
                            placeholder="Motif de décision (journalisé)"
                            className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void handleUserAction(String(selectedUserDetail.user.id), 'VALIDATE')}
                              className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Valider KYC
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUserAction(String(selectedUserDetail.user.id), 'EXAMINE')}
                              className="min-h-[34px] px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                            >
                              Examen manuel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUserAction(String(selectedUserDetail.user.id), 'LOCK_TEMP')}
                              className="min-h-[34px] px-3 rounded-lg bg-slate-700 text-white text-xs font-semibold"
                            >
                              Bloquer temp.
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUserAction(String(selectedUserDetail.user.id), 'SUSPEND')}
                              className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold"
                            >
                              Suspendre
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUserAction(String(selectedUserDetail.user.id), 'REACTIVATE')}
                              className="min-h-[34px] px-3 rounded-lg bg-[#0057FF] text-white text-xs font-semibold"
                            >
                              Réactiver
                            </button>
                            <span className="min-h-[34px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              Compte protégé à vie
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Lifetime Account Protection Summary */}
              <div className="bg-white dark:bg-[#0B1730] border border-emerald-200 dark:border-emerald-900 rounded-2xl p-5 space-y-2">
                <h2 className="text-sm font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  Protection à vie des comptes utilisateurs (Suppression désactivée)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tous les comptes clients RAHIM MONEY sont protégés à vie contre toute suppression. Aucun compte utilisateur ne peut être supprimé ni depuis l’application client ni depuis l’administration.
                </p>
                {deletionRequests.length > 0 && (
                  <div className="pt-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {deletionRequests.map((d) => (
                      <div key={String(d.id)} className="py-2 flex items-center justify-between text-xs">
                        <span>{String(d.rahim_id)} · {String(d.reason)}</span>
                        <span className="font-mono font-bold text-slate-500">{String(d.status)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: RAHIM VERIFY */}
          {tab === 'verify' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(['ALL', 'EXAMEN_MANUEL', 'EN_ATTENTE', 'VERIFIE', 'REFUSE'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVerifyFilter(f)}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${
                      verifyFilter === f
                        ? 'bg-[#0057FF] text-white'
                        : 'bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {f === 'ALL' ? 'Tous les dossiers' : f}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {verifications
                  .filter((v) => verifyFilter === 'ALL' || v.decision === verifyFilter)
                  .map((v) => {
                    let inco: string[] = [];
                    try {
                      inco = JSON.parse(String(v.inconsistencies_json || '[]'));
                    } catch {
                      inco = [];
                    }
                    const vid = String(v.id);
                    return (
                      <div
                        key={vid}
                        className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold">
                              {String(v.first_name)} {String(v.last_name)} ·{' '}
                              <span className="font-mono text-[#0057FF]">{String(v.rahim_id)}</span>
                            </p>
                            <p className="text-xs text-slate-500">
                              Pièce : {String(v.document_type)} ({String(v.document_number_masked || '—')}) · Partenaire KYC :{' '}
                              {String(v.partner_kyc_status)}
                            </p>
                          </div>
                          <div className="text-right text-xs">
                            <p className="font-bold">Décision : {String(v.decision)}</p>
                            <p className="font-mono text-slate-500 tabular-nums">Score risque : {String(v.risk_score)}/100</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                          <span>OTP Tél : {Number(v.phone_otp_verified) ? 'OK' : 'Manquant'}</span>
                          <span>Infos Perso : {Number(v.personal_info_valid) ? 'OK' : 'Incomplet'}</span>
                          <span>Doublons : {Number(v.duplicate_check_passed) ? 'Aucun' : 'Doublon détecté'}</span>
                        </div>

                        {inco.length > 0 && (
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                            {inco.map((msg, i) => (
                              <p key={i}>• {msg}</p>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <input
                            type="text"
                            value={verifyNotes[vid] || ''}
                            onChange={(e) => setVerifyNotes((p) => ({ ...p, [vid]: e.target.value }))}
                            placeholder="Notes d'examen agent..."
                            className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleVerifyDecision(vid, 'VERIFIE')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Valider VERIFIE
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleVerifyDecision(vid, 'EXAMEN_MANUEL')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 text-white text-xs font-semibold"
                            >
                              Examen
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleVerifyDecision(vid, 'REFUSE')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                            >
                              Refuser
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                {verifications.length === 0 && (
                  <p className="text-xs text-slate-500 p-6 bg-white dark:bg-[#0B1730] rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                    Aucun dossier RAHIM VERIFY soumis pour le moment.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB: CARDS MANAGEMENT (PCI-TOKENIZED) */}
          {tab === 'cards' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-[#07142E] dark:text-blue-200">
                <strong>Conformité PCI-DSS :</strong> Ne saisissez jamais de numéro PAN complet ni de code CVV. Seuls la référence tokenisée de l’émetteur partenaire, les 4 derniers chiffres et la date d’expiration sont enregistrés.
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleAssignCard}
                  className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
                >
                  <h2 className="font-display text-sm font-bold flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#0057FF]" />
                    {cardAssignRequestId ? 'Activer une demande de carte existante' : 'Attribuer une carte partenaire'}
                  </h2>

                  <select
                    required
                    value={cardTargetUserId}
                    onChange={(e) => setCardTargetUserId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="">Sélectionner l’utilisateur...</option>
                    {users.map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.rahim_id)} — {String(u.first_name)} {String(u.last_name)}
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={cardTypeInput}
                      onChange={(e) => setCardTypeInput(e.target.value as typeof cardTypeInput)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="virtual_uemoa_visa">Visa UEMOA</option>
                      <option value="virtual_mastercard">Mastercard</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={cardBankInput}
                      onChange={(e) => setCardBankInput(e.target.value)}
                      placeholder="Banque émettrice"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={4}
                      value={cardLast4Input}
                      onChange={(e) => setCardLast4Input(e.target.value.replace(/\D/g, ''))}
                      placeholder="4 derniers chiffres (ex: 4829)"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                    />
                    <input
                      type="text"
                      required
                      maxLength={5}
                      value={cardExpiryInput}
                      onChange={(e) => setCardExpiryInput(e.target.value)}
                      placeholder="Exp MM/AA (ex: 12/29)"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                    />
                  </div>

                  <input
                    type="text"
                    required
                    minLength={8}
                    value={cardTokenInput}
                    onChange={(e) => setCardTokenInput(e.target.value)}
                    placeholder="Référence tokenisée émetteur (ex: TOK-ECO-9928172)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={25000}
                      value={cardDailyInput}
                      onChange={(e) => setCardDailyInput(e.target.value)}
                      placeholder="Plafond jour (FCFA)"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min={100000}
                      value={cardMonthlyInput}
                      onChange={(e) => setCardMonthlyInput(e.target.value)}
                      placeholder="Plafond mois (FCFA)"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>

                  <input
                    type="text"
                    value={cardNotesInput}
                    onChange={(e) => setCardNotesInput(e.target.value)}
                    placeholder="Notes d’émission ou conformité..."
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 min-h-[42px] rounded-xl bg-[#0057FF] text-white font-semibold"
                    >
                      Activer / Attribuer la carte
                    </button>
                    {cardAssignRequestId && (
                      <button
                        type="button"
                        onClick={() => setCardAssignRequestId('')}
                        className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700"
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                </form>

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold">
                    Demandes & Cartes émises ({cardsData.cards.length})
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
                    {cardsData.cards.length === 0 ? (
                      <p className="py-6 text-xs text-slate-500 text-center">Aucune carte ou demande enregistrée.</p>
                    ) : (
                      cardsData.cards.map((c) => {
                        const cid = String(c.id);
                        const frozen = Number(c.is_frozen) === 1;
                        return (
                          <div key={cid} className="py-3 space-y-2 text-xs">
                            <div className="flex flex-wrap justify-between gap-2">
                              <div>
                                <p className="font-bold">
                                  {String(c.first_name)} {String(c.last_name)} ·{' '}
                                  <span className="font-mono text-[#0057FF]">{String(c.rahim_id)}</span>
                                </p>
                                <p className="text-slate-500 font-mono">
                                  {String(c.masked_pan)} · {String(c.partner_bank)} · Exp {String(c.expiry_label)}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  Statut : <strong>{String(c.status)}</strong> · Gel : {frozen ? 'Oui' : 'Non'} · Solde Test :{' '}
                                  {formatFCFA(Number(c.sandbox_card_balance || 0))} / Réel : {formatFCFA(Number(c.card_balance || 0))}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {c.status !== 'active_partner' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCardTargetUserId(String(c.user_id));
                                    setCardAssignRequestId(cid);
                                    setCardBankInput(String(c.partner_bank || 'Ecobank Côte d’Ivoire'));
                                  }}
                                  className="min-h-[30px] px-2.5 rounded-lg bg-[#0057FF] text-white font-semibold"
                                >
                                  Attribuer jeton & activer
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAdminCardPatch(cid, {
                                    isFrozen: !frozen,
                                    reason: frozen ? 'Déblocage administrateur' : 'Gel de sécurité administrateur',
                                  })
                                }
                                className="min-h-[30px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                              >
                                {frozen ? 'Débloquer' : 'Geler'}
                              </button>
                              {c.status !== 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdminCardPatch(cid, {
                                      status: 'suspended',
                                      reason: 'Suspension administrative carte',
                                    })
                                  }
                                  className="min-h-[30px] px-2.5 rounded-lg bg-amber-600 text-white font-semibold"
                                >
                                  Suspendre
                                </button>
                              )}
                              {c.status === 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdminCardPatch(cid, {
                                      status: 'active_partner',
                                      reason: 'Réactivation administrative carte',
                                    })
                                  }
                                  className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold"
                                >
                                  Réactiver
                                </button>
                              )}
                              {c.status !== 'disabled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdminCardPatch(cid, {
                                      status: 'disabled',
                                      reason: 'Désactivation définitive carte',
                                    })
                                  }
                                  className="min-h-[30px] px-2.5 rounded-lg bg-red-600 text-white font-semibold"
                                >
                                  Désactiver
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Card Transactions Feed */}
              <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold">
                  Historique des recharges & paiements cartes ({cardsData.cardTransactions.length})
                </h3>
                {cardsData.cardTransactions.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune opération carte enregistrée.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                    {cardsData.cardTransactions.map((t) => (
                      <div key={String(t.id)} className="py-2 flex justify-between text-xs">
                        <span>
                          <strong>{String(t.rahim_id)}</strong> · {String(t.reference)} · {String(t.recipient_name)}
                        </span>
                        <span className="font-mono font-bold tabular-nums">{formatFCFA(Number(t.total_amount || 0))}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: IBAN MANAGEMENT */}
          {tab === 'ibans' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleAssignIban}
                  className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
                >
                  <h2 className="font-display text-sm font-bold flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-[#0057FF]" />
                    Attribuer un IBAN officiel UEMOA (Modulo 97)
                  </h2>

                  <select
                    required
                    value={ibanTargetUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setIbanTargetUserId(uid);
                      const found = users.find((u) => String(u.id) === uid);
                      if (found) setIbanHolderInput(`${String(found.first_name)} ${String(found.last_name)}`.trim());
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="">Sélectionner l’utilisateur...</option>
                    {users.map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.rahim_id)} — {String(u.first_name)} {String(u.last_name)}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    required
                    value={ibanValueInput}
                    onChange={(e) => setIbanValueInput(e.target.value)}
                    placeholder="IBAN UEMOA (ex: CI93 CI008 0111 0000 0000 0000 0093)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ibanBicInput}
                      onChange={(e) => setIbanBicInput(e.target.value)}
                      placeholder="Code BIC / SWIFT"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                    />
                    <input
                      type="text"
                      value={ibanBankInput}
                      onChange={(e) => setIbanBankInput(e.target.value)}
                      placeholder="Banque teneur de compte"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ibanHolderInput}
                      onChange={(e) => setIbanHolderInput(e.target.value)}
                      placeholder="Nom du titulaire"
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <select
                      value={ibanStatusInput}
                      onChange={(e) => setIbanStatusInput(e.target.value as typeof ibanStatusInput)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    >
                      <option value="VERIFIED">Vérifié (VERIFIED)</option>
                      <option value="PENDING_VERIFICATION">En vérification</option>
                      <option value="SUSPENDED">Suspendu</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    value={ibanNotesInput}
                    onChange={(e) => setIbanNotesInput(e.target.value)}
                    placeholder="Motif / référence d’attribution..."
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />

                  <button
                    type="submit"
                    className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white font-semibold"
                  >
                    Valider & Associer l’IBAN
                  </button>
                </form>

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold">
                    IBAN associés ({ibansData.ibans.length})
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
                    {ibansData.ibans.length === 0 ? (
                      <p className="py-6 text-xs text-slate-500 text-center">Aucun IBAN associé pour le moment.</p>
                    ) : (
                      ibansData.ibans.map((ib) => {
                        const ibid = String(ib.id);
                        return (
                          <div key={ibid} className="py-3 space-y-2 text-xs">
                            <div className="flex flex-wrap justify-between gap-2">
                              <div>
                                <p className="font-bold">
                                  {String(ib.account_holder)} · <span className="font-mono text-[#0057FF]">{String(ib.rahim_id)}</span>
                                </p>
                                <p className="font-mono text-slate-600 dark:text-slate-300">{String(ib.iban)}</p>
                                <p className="text-[11px] text-slate-500">
                                  {String(ib.bank_name)} · BIC {String(ib.bic)} · Statut : <strong>{String(ib.status)}</strong>
                                </p>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={ibanReassignByRow[ibid] || ''}
                                onChange={(e) => setIbanReassignByRow((p) => ({ ...p, [ibid]: e.target.value }))}
                                placeholder="Nouvel IBAN (optionnel si réaffectation)"
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                              />
                              <input
                                type="text"
                                value={ibanReasonByRow[ibid] || ''}
                                onChange={(e) => setIbanReasonByRow((p) => ({ ...p, [ibid]: e.target.value }))}
                                placeholder="Motif obligatoire (4+ caractères)..."
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handlePatchIban(ibid, 'VERIFIED')}
                                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold"
                              >
                                Valider / Mettre à jour
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePatchIban(ibid, 'SUSPENDED')}
                                className="min-h-[30px] px-2.5 rounded-lg bg-red-600 text-white font-semibold"
                              >
                                Suspendre IBAN
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* IBAN Audit History */}
              <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold">
                  Historique d’audit des modifications IBAN ({ibansData.ibanHistory.length})
                </h3>
                {ibansData.ibanHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune modification IBAN enregistrée.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                    {ibansData.ibanHistory.map((h) => (
                      <div key={String(h.id)} className="py-2 text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <p className="font-bold">
                            [{String(h.action)}] @{String(h.actor_username)} · {String(h.previous_status || '—')} → {String(h.new_status)}
                          </p>
                          <p className="text-slate-500 font-mono">
                            {String(h.previous_iban || '—')} → {String(h.new_iban)} · Motif : {String(h.reason)}
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-400">{String(h.created_at).slice(0, 16)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: FINANCE & GRAND LIVRE */}
          {tab === 'finance' && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'transactions', label: 'Transactions & LBC' },
                  { id: 'wallets', label: 'Portefeuilles' },
                  { id: 'ledger', label: 'Grand Livre (Partie Double)' },
                  { id: 'adjustments', label: 'Ajustements & Double Contrôle' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setFinanceTab(st.id as typeof financeTab)}
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                      financeTab === st.id
                        ? 'bg-[#07142E] dark:bg-[#0057FF] text-white'
                        : 'bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {financeTab === 'transactions' && (
                <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {financeData.transactions.length === 0 ? (
                      <p className="p-6 text-xs text-slate-500 text-center">Aucune transaction enregistrée.</p>
                    ) : (
                      financeData.transactions.map((t) => {
                        const flagged = Number(t.flagged_suspicious) === 1;
                        return (
                          <div key={String(t.id)} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="space-y-0.5">
                              <p className="font-bold">
                                {String(t.reference)} · {String(t.recipient_name)} ({String(t.channel)})
                              </p>
                              <p className="text-slate-500">
                                Statut : {String(t.status)} · Env : {String(t.environment)} · {String(t.created_at).slice(0, 16)}
                              </p>
                              {flagged && (
                                <p className="text-red-600 font-semibold">LBC/FT : {String(t.flag_reason || 'Signalée')}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-bold text-sm tabular-nums">
                                {formatFCFA(Number(t.total_amount || 0))}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleFlagTx(String(t.id), flagged)}
                                className={`min-h-[34px] px-3 rounded-lg font-semibold ${
                                  flagged ? 'bg-red-600 text-white' : 'border border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {flagged ? 'Lever LBC' : 'Signaler LBC'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {financeTab === 'wallets' && (
                <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                  {financeData.wallets.map((w) => (
                    <div key={String(w.user_id)} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold">
                          {String(w.first_name)} {String(w.last_name)} ·{' '}
                          <span className="font-mono text-[#0057FF]">{String(w.rahim_id)}</span>
                        </p>
                        <p className="text-slate-500 tabular-nums">
                          Plafond jour : {formatFCFA(Number(w.daily_limit || 0))} · Mois :{' '}
                          {formatFCFA(Number(w.monthly_limit || 0))}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums space-y-0.5">
                        <p className="font-bold">Réel : {formatFCFA(Number(w.available_balance || 0))}</p>
                        <p className="text-slate-500">
                          Coffre : {formatFCFA(Number(w.vault_balance || 0))} · Test :{' '}
                          {formatFCFA(Number(w.sandbox_balance || 0))}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {financeTab === 'ledger' && (
                <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                    <span className="font-bold flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-[#0057FF]" />
                      Journal comptable en partie double (immuable)
                    </span>
                    {stats && (
                      <span className="font-mono tabular-nums">
                        Débits: {formatFCFA(stats.ledgerDebits)} | Crédits: {formatFCFA(stats.ledgerCredits)}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {financeData.ledgerEntries.length === 0 ? (
                      <p className="py-6 text-xs text-slate-500 text-center">Aucune écriture comptable pour le moment.</p>
                    ) : (
                      financeData.ledgerEntries.map((e) => (
                        <div key={String(e.id)} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-mono font-bold">
                              {String(e.tx_ref)} · {String(e.account_code)}
                            </p>
                            <p className="text-slate-500">{String(e.description)}</p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <span className={e.entry_type === 'CREDIT' ? 'text-emerald-600 font-bold' : 'text-red-600 font-bold'}>
                              {String(e.entry_type)} {formatFCFA(Number(e.amount || 0))}
                            </span>
                            <p className="text-[10px] text-slate-400">{String(e.created_at).slice(0, 16)}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {financeTab === 'adjustments' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {hasPerm('ADMIN_FINANCE_ADJUST') && (
                    <form
                      onSubmit={handleRequestAdjustment}
                      className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                    >
                      <h3 className="font-display text-sm font-bold">
                        Initier un remboursement ou ajustement comptable
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Aucun administrateur ne peut modifier un solde directement : toute écriture exige une approbation par un second administrateur différent.
                      </p>
                      <select
                        required
                        value={adjTargetUserId}
                        onChange={(e) => setAdjTargetUserId(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                      >
                        <option value="">Sélectionner le compte client...</option>
                        {users.map((u) => (
                          <option key={String(u.id)} value={String(u.id)}>
                            {String(u.rahim_id)} — {String(u.first_name)} {String(u.last_name)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={adjType}
                        onChange={(e) => setAdjType(e.target.value as typeof adjType)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                      >
                        <option value="REFUND">Remboursement client (Crédit)</option>
                        <option value="CREDIT_CORRECTION">Correction créditrice</option>
                        <option value="DEBIT_CORRECTION">Correction débitrice</option>
                      </select>
                      <input
                        type="number"
                        required
                        min={100}
                        value={adjAmount}
                        onChange={(e) => setAdjAmount(e.target.value)}
                        placeholder="Montant en FCFA"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs tabular-nums"
                      />
                      <textarea
                        required
                        minLength={5}
                        rows={3}
                        value={adjReason}
                        onChange={(e) => setAdjReason(e.target.value)}
                        placeholder="Justification comptable obligatoire..."
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                      />
                      <button
                        type="submit"
                        className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                      >
                        Soumettre à double validation
                      </button>
                    </form>
                  )}

                  <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                    <h3 className="font-display text-sm font-bold">Demandes d’ajustement</h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {financeData.adjustments.length === 0 ? (
                        <p className="py-6 text-xs text-slate-500 text-center">Aucun ajustement enregistré.</p>
                      ) : (
                        financeData.adjustments.map((a) => {
                          const isSameAuthor = String(a.requested_by_admin_id) === admin.id;
                          return (
                            <div key={String(a.id)} className="py-3 space-y-2 text-xs">
                              <div className="flex justify-between">
                                <span className="font-mono font-bold">
                                  {String(a.reference)} · {String(a.adjustment_type)}
                                </span>
                                <span className="font-mono font-bold tabular-nums">
                                  {formatFCFA(Number(a.amount || 0))}
                                </span>
                              </div>
                              <p className="text-slate-500">
                                Motif : {String(a.reason)} · Statut : <strong>{String(a.status)}</strong>
                              </p>
                              {a.status === 'PENDING_SECOND_APPROVAL' && hasPerm('ADMIN_FINANCE_ADJUST') && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isSameAuthor}
                                    onClick={() => void handleResolveAdjustment(String(a.id), true)}
                                    className="min-h-[32px] px-3 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40"
                                  >
                                    {isSameAuthor ? '2e Admin requis' : 'Approuver & Exécuter'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleResolveAdjustment(String(a.id), false)}
                                    className="min-h-[32px] px-3 rounded-lg bg-red-600 text-white font-semibold"
                                  >
                                    Rejeter
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: CENTRE DE GESTION FINANCIÈRE */}
          {tab === 'finance_center' && financeCenterData && (
            <AdminFinanceCenterPanel
              data={financeCenterData}
              currentAdminId={admin.id}
              canAdjust={hasPerm('ADMIN_FINANCE_ADJUST')}
              canEditConfig={hasPerm('ADMIN_CONFIG_EDIT')}
              onRefresh={loadActiveTabData}
              onNotice={showNotice}
              onError={setGlobalError}
            />
          )}

          {/* TAB: CONFIG (SUPER ADMIN) */}
          {tab === 'config' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={handleSaveConfig}
                className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#0057FF]" />
                  Tarifs, Plafonds & Services actifs
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Frais Transfert (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={sysConfig.transfer_fee_pct}
                      onChange={(e) => setSysConfig((s) => ({ ...s, transfer_fee_pct: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Frais PI-SPI (FCFA)</label>
                    <input
                      type="number"
                      value={sysConfig.pispi_fee_fixed}
                      onChange={(e) => setSysConfig((s) => ({ ...s, pispi_fee_fixed: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Frais Factures (FCFA)</label>
                    <input
                      type="number"
                      value={sysConfig.bill_fee_fixed}
                      onChange={(e) => setSysConfig((s) => ({ ...s, bill_fee_fixed: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Plafond Jour</label>
                    <input
                      type="number"
                      value={sysConfig.daily_transfer_limit}
                      onChange={(e) => setSysConfig((s) => ({ ...s, daily_transfer_limit: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Plafond Mois</label>
                    <input
                      type="number"
                      value={sysConfig.monthly_transfer_limit}
                      onChange={(e) => setSysConfig((s) => ({ ...s, monthly_transfer_limit: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Limite Retrait</label>
                    <input
                      type="number"
                      value={sysConfig.withdrawal_limit}
                      onChange={(e) => setSysConfig((s) => ({ ...s, withdrawal_limit: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Seuil Risque KYC</label>
                    <input
                      type="number"
                      value={sysConfig.auto_kyc_max_risk_score}
                      onChange={(e) => setSysConfig((s) => ({ ...s, auto_kyc_max_risk_score: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold">Activation des services financiers</p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {(
                      [
                        ['transfers', 'Transferts'],
                        ['pispi', 'PI-SPI'],
                        ['bills', 'Paiements & Factures'],
                        ['vault', 'Coffre'],
                        ['cards', 'Cartes virtuelles'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <label key={k} className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sysConfig.services[k]}
                          onChange={(e) =>
                            setSysConfig((s) => ({
                              ...s,
                              services: { ...s.services, [k]: e.target.checked },
                            }))
                          }
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  required
                  value={cfgReason}
                  onChange={(e) => setCfgReason(e.target.value)}
                  placeholder="Motif réglementaire ou commercial du changement..."
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                >
                  Enregistrer les paramètres plateforme
                </button>
              </form>

              <div className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Historique des modifications</h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                  {cfgHistory.map((h) => (
                    <div key={String(h.id)} className="py-2.5 text-xs space-y-0.5">
                      <p className="font-bold">
                        @{String(h.changed_by_username)} · {String(h.reason)}
                      </p>
                      <p className="text-[11px] text-slate-500">{String(h.created_at).slice(0, 16)}</p>
                    </div>
                  ))}
                  {cfgHistory.length === 0 && <p className="text-xs text-slate-500">Aucun historique enregistré.</p>}
                </div>
              </div>
            </div>
          )}

          {/* TAB: TEAM (SUPER ADMIN) */}
          {tab === 'team' && (
            <div className="space-y-6">
              {createdAdminTotp && (
                <div className="p-5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-col sm:flex-row items-center gap-5">
                  <QrCodeSvg value={createdAdminTotp.totpUri} size={140} label={createdAdminTotp.username} />
                  <div className="space-y-2 text-xs flex-1">
                    <p className="font-bold text-[#0057FF]">
                      Clé 2FA TOTP à remettre de façon sécurisée à @{createdAdminTotp.username} ({createdAdminTotp.role})
                    </p>
                    <p className="font-mono font-bold select-all">{createdAdminTotp.totpSecret}</p>
                    <button
                      type="button"
                      onClick={() => setCreatedAdminTotp(null)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#07142E] text-white font-semibold"
                    >
                      Fermer cet aperçu unique
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleCreateAdmin}
                  className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                >
                  <h2 className="font-display text-sm font-bold flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#0057FF]" />
                    Ajouter un administrateur ou agent
                  </h2>
                  <input
                    type="text"
                    required
                    value={newAdmFullName}
                    onChange={(e) => setNewAdmFullName(e.target.value)}
                    placeholder="Nom complet"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newAdmUsername}
                      onChange={(e) => setNewAdmUsername(e.target.value)}
                      placeholder="Identifiant (ex. fatou.kyc)"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                    />
                    <input
                      type="email"
                      required
                      value={newAdmEmail}
                      onChange={(e) => setNewAdmEmail(e.target.value)}
                      placeholder="E-mail"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                    />
                  </div>
                  <input
                    type="tel"
                    value={newAdmPhone}
                    onChange={(e) => setNewAdmPhone(e.target.value)}
                    placeholder="Téléphone (+225 07 XX XX XX XX)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs"
                  />
                  <select
                    value={newAdmRole}
                    onChange={(e) => setNewAdmRole(e.target.value as AdminRole)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    <option value="VERIFICATION_AGENT">AGENT DE VÉRIFICATION</option>
                    <option value="SUPPORT_AGENT">AGENT SUPPORT</option>
                    <option value="ADMIN">ADMINISTRATEUR</option>
                    <option value="SUPER_ADMIN">SUPER ADMINISTRATEUR</option>
                  </select>
                  <input
                    type="text"
                    value={newAdmResp}
                    onChange={(e) => setNewAdmResp(e.target.value)}
                    placeholder="Responsabilités assignées..."
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={newAdmPassword}
                    onChange={(e) => setNewAdmPassword(e.target.value)}
                    placeholder="Mot de passe initial (10+ caractères)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                  />
                  <button
                    type="submit"
                    className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white text-xs font-semibold"
                  >
                    Créer le compte & générer clé 2FA
                  </button>
                </form>

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold">Équipe d’administration ({team.length})</h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {team.map((m) => (
                      <div key={String(m.id)} className="py-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-bold">
                              {String(m.full_name)} · <span className="font-mono text-[#0057FF]">@{String(m.username)}</span>
                            </p>
                            <p className="text-slate-500">
                              {roleLabels[m.role as AdminRole] || String(m.role)} · Statut :{' '}
                              <strong>{String(m.status)}</strong> {m.phone ? `· ${String(m.phone)}` : ''}
                            </p>
                            {Boolean(m.responsibilities) && (
                              <p className="text-[11px] text-slate-400">{String(m.responsibilities)}</p>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleViewAdminActivity(String(m.id), String(m.username))}
                              className="min-h-[30px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                            >
                              Activité
                            </button>
                            {String(m.id) !== admin.id && (
                              <>
                                {m.status === 'ACTIVE' ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateAdmin(String(m.id), { status: 'SUSPENDED' })}
                                    className="min-h-[30px] px-2.5 rounded-lg bg-amber-600 text-white font-semibold"
                                  >
                                    Suspendre
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateAdmin(String(m.id), { status: 'ACTIVE' })}
                                    className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold"
                                  >
                                    Activer
                                  </button>
                                )}
                                {m.status !== 'REVOKED' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateAdmin(String(m.id), { status: 'REVOKED' })}
                                    className="min-h-[30px] px-2.5 rounded-lg bg-red-600 text-white font-semibold"
                                  >
                                    Révoquer
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {selectedAdminActivity && (
                    <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                      <p className="text-xs font-bold">Activité récente de @{selectedAdminActivity.username}</p>
                      {selectedAdminActivity.logs.length === 0 ? (
                        <p className="text-[11px] text-slate-500">Aucune action journalisée.</p>
                      ) : (
                        selectedAdminActivity.logs.slice(0, 8).map((l) => (
                          <p key={String(l.id)} className="text-[11px] text-slate-600 dark:text-slate-300">
                            {String(l.created_at).slice(0, 16)} · <strong>{String(l.action)}</strong> — {String(l.details)}
                          </p>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: TICKETS */}
          {tab === 'tickets' && (
            <div className="space-y-3">
              {tickets.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 bg-white dark:bg-[#0B1730] rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
                  Aucune réclamation client en attente.
                </p>
              ) : (
                tickets.map((t) => {
                  const tid = String(t.id);
                  return (
                    <div
                      key={tid}
                      className="p-5 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                    >
                      <div className="flex justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold">{String(t.subject)}</p>
                          <p className="text-slate-500">
                            {String(t.user_rahim_id || t.user_id)} · Catégorie : {String(t.category)} · Statut :{' '}
                            <strong>{String(t.status)}</strong>
                          </p>
                        </div>
                        <span className="text-slate-400">{String(t.created_at).slice(0, 16)}</span>
                      </div>
                      <p className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900">{String(t.message)}</p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={ticketReplies[tid] ?? String(t.admin_response || '')}
                          onChange={(e) => setTicketReplies((p) => ({ ...p, [tid]: e.target.value }))}
                          placeholder="Réponse support au client..."
                          className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => void handleUpdateTicket(tid, 'IN_REVIEW')}
                          className="min-h-[38px] px-3 rounded-xl bg-amber-600 text-white font-semibold"
                        >
                          En cours
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdateTicket(tid, 'RESOLVED')}
                          className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white font-semibold"
                        >
                          Résolu
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB: SECURITY, SESSIONS & AUDIT */}
          {tab === 'security' && (
            <div className="space-y-5">
              {hasPerm('ADMIN_MANAGE_TEAM') && (
                <div className="flex items-center justify-between p-4 rounded-2xl bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800">
                  <div className="text-xs">
                    <p className="font-bold">Sauvegarde comptable & utilisateurs (JSON)</p>
                    <p className="text-slate-500">Exporte les portefeuilles, transactions et écritures du Grand Livre.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleExportSnapshot()}
                    className="min-h-[40px] px-4 rounded-xl bg-[#07142E] dark:bg-[#0057FF] text-white text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Exporter sauvegarde
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#0057FF]" />
                    Sessions administrateurs
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[320px] overflow-y-auto">
                    {sessions.map((s) => (
                      <div key={String(s.id)} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-bold">
                            {s.username ? `@${String(s.username)}` : 'Ma session'} · IP : {String(s.ip_address)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {Number(s.revoked) === 1 ? 'Révoquée' : 'Active'} · {String(s.created_at).slice(0, 16)}
                          </p>
                        </div>
                        {Number(s.revoked) === 0 && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeSession(String(s.id))}
                            className="min-h-[30px] px-2.5 rounded-lg bg-red-600 text-white font-semibold"
                          >
                            Révoquer
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {hasPerm('ADMIN_AUDIT_LOGS') && (
                  <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                    <h2 className="font-display text-sm font-bold flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                      Journal des connexions & alertes IP
                    </h2>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[320px] overflow-y-auto">
                      {loginLogs.map((l) => (
                        <div key={String(l.id)} className="py-2 text-xs flex items-center justify-between gap-2">
                          <div>
                            <p className="font-bold flex items-center gap-1.5">
                              {Number(l.success) === 1 ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-red-600" />
                              )}
                              <span>{String(l.username_attempted)}</span>
                              {Number(l.suspicious) === 1 && (
                                <span className="text-amber-600 font-bold">[Suspecte]</span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              IP : {String(l.ip_address)} {l.failure_reason ? `· ${String(l.failure_reason)}` : ''}
                            </p>
                          </div>
                          <span className="text-[11px] text-slate-400">{String(l.created_at).slice(0, 16)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {hasPerm('ADMIN_AUDIT_LOGS') && (
                <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold flex items-center gap-2">
                    <FileWarning className="w-4 h-4 text-[#0057FF]" />
                    Journal d’audit immuable ({auditLogs.length})
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[360px] overflow-y-auto">
                    {auditLogs.map((a) => (
                      <div key={String(a.id)} className="py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">
                            [{String(a.severity)}] {String(a.action)} · @{String(a.actor_label)}
                          </p>
                          <p className="text-slate-500">{String(a.details)}</p>
                        </div>
                        <span className="text-[11px] text-slate-400">{String(a.created_at).slice(0, 19)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: ASSURANCES (ÉVALUATION & AJOUT OPTIONS) */}
          {tab === 'insurance' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold">
                  Demandes d’assurance à évaluer ({insuranceData.requests.length})
                </h2>
                {insuranceData.requests.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune demande d’assurance pour le moment.</p>
                ) : (
                  <div className="space-y-3">
                    {insuranceData.requests.map((r) => {
                      const rid = String(r.id);
                      return (
                        <div key={rid} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold">
                                <span className="font-mono text-[#0057FF]">{String(r.reference)}</span> · {String(r.title)} ({String(r.family)} / {String(r.sub_option)})
                              </p>
                              <p className="text-slate-500">
                                Client : {String(r.first_name || '')} {String(r.last_name || '')} ({String(r.rahim_id || r.user_id)}) · Tél : {String(r.phone)}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#0057FF]">
                              {formatFCFA(Number(r.monthly_premium || 0))}/mois · {String(r.status)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">
                            <strong>Bénéficiaire :</strong> {String(r.beneficiary_details)} · <strong>Détails bien/véhicule :</strong> {String(r.asset_details || '—')}
                          </p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={insNotes[rid] ?? String(r.admin_notes || '')}
                              onChange={(e) => setInsNotes((p) => ({ ...p, [rid]: e.target.value }))}
                              placeholder="Notes / décision administrateur..."
                              className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleReviewInsurance(rid, 'VALIDE')}
                                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white font-semibold"
                              >
                                Valider
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewInsurance(rid, 'EN_EXAMEN')}
                                className="min-h-[38px] px-3 rounded-xl bg-amber-600 text-white font-semibold"
                              >
                                Examen
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewInsurance(rid, 'REFUSE')}
                                className="min-h-[38px] px-3 rounded-xl bg-red-600 text-white font-semibold"
                              >
                                Refuser
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {hasPerm('ADMIN_FINANCE_ADJUST') && (
                  <form
                    onSubmit={handleCreateInsuranceOption}
                    className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
                  >
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#0057FF]" />
                      Ajouter une option d’assurance
                    </h3>
                    <input
                      type="text"
                      required
                      value={newInsFamily}
                      onChange={(e) => setNewInsFamily(e.target.value)}
                      placeholder="Famille (ex. Assurance accident de route, Assurance maison...)"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={newInsSubOption}
                        onChange={(e) => setNewInsSubOption(e.target.value)}
                        placeholder="Sous-option (ex. Moto, Villa)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        required
                        value={newInsTitle}
                        onChange={(e) => setNewInsTitle(e.target.value)}
                        placeholder="Titre de la formule"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={100}
                        required
                        value={newInsPremium}
                        onChange={(e) => setNewInsPremium(e.target.value)}
                        placeholder="Prime mensuelle (FCFA)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                      <input
                        type="number"
                        min={10000}
                        required
                        value={newInsCoverage}
                        onChange={(e) => setNewInsCoverage(e.target.value)}
                        placeholder="Plafond couverture (FCFA)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newInsDesc}
                      onChange={(e) => setNewInsDesc(e.target.value)}
                      placeholder="Description des garanties..."
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <button type="submit" className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white font-semibold">
                      Ajouter cette formule au catalogue
                    </button>
                  </form>
                )}

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                  <h3 className="font-display text-sm font-bold">
                    Options d’assurance actives ({insuranceData.options.length})
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
                    {insuranceData.options.map((o) => (
                      <div key={String(o.id)} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">
                            {String(o.family)} · {String(o.sub_option)} — {String(o.title)}
                          </p>
                          <p className="text-slate-500 font-mono">
                            {formatFCFA(Number(o.monthly_premium || 0))}/mois · Plafond {formatFCFA(Number(o.coverage_amount || 0))}
                          </p>
                        </div>
                        {hasPerm('ADMIN_FINANCE_ADJUST') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteInsuranceOption(String(o.id))}
                            className="p-2 text-slate-400 hover:text-red-500"
                            aria-label="Supprimer option assurance"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: CRÉDITS (ÉVALUATION PHOTOS FACTURE & CNI + AJOUT OPTIONS) */}
          {tab === 'credits' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold">
                  Demandes de crédit (5 000 F à 815 000 F) ({creditsData.requests.length})
                </h2>
                {creditsData.requests.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune demande de crédit enregistrée.</p>
                ) : (
                  <div className="space-y-4">
                    {creditsData.requests.map((c) => {
                      const cid = String(c.id);
                      const invPhoto = String(c.invoice_photo_data || '');
                      const idPhoto = String(c.id_photo_data || '');
                      return (
                        <div key={cid} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-sm">
                                <span className="font-mono text-[#0057FF]">{String(c.reference)}</span> ·{' '}
                                {String(c.first_name || '')} {String(c.last_name || '')} ({String(c.rahim_id || c.user_id)})
                              </p>
                              <p className="text-slate-500">
                                N° Facture : <span className="font-mono">{String(c.invoice_number)}</span> · N° Pièce : <span className="font-mono">{String(c.id_number)}</span> · Durée : {String(c.duration_months)} mois
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono text-base font-extrabold text-[#0057FF]">{formatFCFA(Number(c.amount || 0))}</p>
                              <p className="font-bold">{String(c.status)}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-3 text-[11px]">
                            <a
                              href={`https://wa.me/${String(c.whatsapp_phone || '').replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp : {String(c.whatsapp_phone)}
                            </a>
                            <span className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 font-mono">
                              Tél : {String(c.personal_phone)}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800">
                              E-mail : {String(c.email)}
                            </span>
                            {Boolean(c.purpose) && <span>Motif : {String(c.purpose)}</span>}
                          </div>

                          {/* Preuves photos cliquables */}
                          <div className="flex flex-wrap gap-3">
                            {invPhoto && (
                              <button
                                type="button"
                                onClick={() => setLightboxImage({ title: `Facture ${String(c.invoice_number)}`, url: invPhoto })}
                                className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:border-[#0057FF]"
                              >
                                <img src={invPhoto} alt="Facture" className="w-14 h-14 rounded-lg object-cover" />
                                <span className="font-semibold inline-flex items-center gap-1">
                                  <Eye className="w-3.5 h-3.5 text-[#0057FF]" />
                                  Voir photo facture
                                </span>
                              </button>
                            )}
                            {idPhoto && (
                              <button
                                type="button"
                                onClick={() => setLightboxImage({ title: `Pièce d’identité ${String(c.id_number)}`, url: idPhoto })}
                                className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:border-[#0057FF]"
                              >
                                <img src={idPhoto} alt="Pièce d'identité" className="w-14 h-14 rounded-lg object-cover" />
                                <span className="font-semibold inline-flex items-center gap-1">
                                  <Eye className="w-3.5 h-3.5 text-[#0057FF]" />
                                  Voir pièce d’identité
                                </span>
                              </button>
                            )}
                          </div>

                          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                            <input
                              type="checkbox"
                              checked={Boolean(credDisburseMap[cid])}
                              onChange={(e) => setCredDisburseMap((p) => ({ ...p, [cid]: e.target.checked }))}
                            />
                            <span>Créditer le portefeuille client ({formatFCFA(Number(c.amount || 0))}) lors de la validation</span>
                          </label>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={credNotes[cid] ?? String(c.admin_notes || '')}
                              onChange={(e) => setCredNotes((p) => ({ ...p, [cid]: e.target.value }))}
                              placeholder="Observation / motif de validation ou refus..."
                              className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleReviewCredit(cid, 'VALIDE')}
                                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white font-semibold"
                              >
                                Valider
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewCredit(cid, 'EN_EXAMEN')}
                                className="min-h-[38px] px-3 rounded-xl bg-amber-600 text-white font-semibold"
                              >
                                Examen
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewCredit(cid, 'REFUSE')}
                                className="min-h-[38px] px-3 rounded-xl bg-red-600 text-white font-semibold"
                              >
                                Refuser
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {hasPerm('ADMIN_FINANCE_ADJUST') && (
                  <form
                    onSubmit={handleCreateCreditOption}
                    className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
                  >
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#0057FF]" />
                      Ajouter une option de crédit (5 000 – 815 000 F)
                    </h3>
                    <input
                      type="text"
                      required
                      value={newCredTitle}
                      onChange={(e) => setNewCredTitle(e.target.value)}
                      placeholder="Nom de la formule"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={5000}
                        max={815000}
                        required
                        value={newCredMin}
                        onChange={(e) => setNewCredMin(e.target.value)}
                        placeholder="Min FCFA (5000)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                      <input
                        type="number"
                        min={5000}
                        max={815000}
                        required
                        value={newCredMax}
                        onChange={(e) => setNewCredMax(e.target.value)}
                        placeholder="Max FCFA (815000)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={1}
                        required
                        value={newCredDuration}
                        onChange={(e) => setNewCredDuration(e.target.value)}
                        placeholder="Durée (mois)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                      <input
                        type="number"
                        step="0.5"
                        required
                        value={newCredRate}
                        onChange={(e) => setNewCredRate(e.target.value)}
                        placeholder="Taux (%)"
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newCredDesc}
                      onChange={(e) => setNewCredDesc(e.target.value)}
                      placeholder="Conditions / description..."
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                    <button type="submit" className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white font-semibold">
                      Ajouter cette option de crédit
                    </button>
                  </form>
                )}

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                  <h3 className="font-display text-sm font-bold">
                    Formules de crédit disponibles ({creditsData.options.length})
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[360px] overflow-y-auto">
                    {creditsData.options.map((o) => (
                      <div key={String(o.id)} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">{String(o.title)}</p>
                          <p className="text-slate-500 font-mono">
                            {formatFCFA(Number(o.min_amount || 0))} – {formatFCFA(Number(o.max_amount || 0))} · {String(o.duration_months)} mois ({String(o.interest_rate_pct)}%)
                          </p>
                        </div>
                        {hasPerm('ADMIN_FINANCE_ADJUST') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCreditOption(String(o.id))}
                            className="p-2 text-slate-400 hover:text-red-500"
                            aria-label="Supprimer formule crédit"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: VENTE & PRODUITS (VÉRIFICATION IMAGES & DESCRIPTIONS + CATÉGORIES) */}
          {tab === 'sales' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold">
                  Produits soumis à vérification ({salesData.products.length})
                </h2>
                {salesData.products.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucun produit soumis pour le moment.</p>
                ) : (
                  <div className="space-y-4">
                    {salesData.products.map((p) => {
                      const pid = String(p.id);
                      let imgs: string[] = [];
                      try {
                        imgs = JSON.parse(String(p.images_json || '[]'));
                      } catch {
                        imgs = [];
                      }
                      return (
                        <div key={pid} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 space-y-3 text-xs">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-bold text-sm">
                                <span className="font-mono text-[#0057FF]">{String(p.reference)}</span> · {String(p.title)}
                              </p>
                              <p className="text-slate-500">
                                Catégorie : <strong>{String(p.category_name)}</strong> · Vendeur : {String(p.seller_name)} ({String(p.rahim_id || p.seller_user_id)})
                              </p>
                              <p className="text-slate-500 inline-flex items-center gap-2 pt-0.5">
                                <Phone className="w-3.5 h-3.5" /> {String(p.seller_phone)} · WhatsApp : {String(p.seller_whatsapp)}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono text-base font-extrabold text-[#0057FF]">{formatFCFA(Number(p.price || 0))}</p>
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                  p.status === 'VALIDE'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : p.status === 'REFUSE'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-700'
                                }`}
                              >
                                {String(p.status)}
                              </span>
                            </div>
                          </div>

                          <p className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 leading-relaxed">
                            {String(p.description)}
                          </p>

                          {imgs.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {imgs.map((img, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => setLightboxImage({ title: `${String(p.title)} — Photo ${i + 1}`, url: img })}
                                  className="relative group rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700"
                                >
                                  <img src={img} alt={`Produit ${i + 1}`} className="w-20 h-20 object-cover" />
                                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                                    <Eye className="w-4 h-4" />
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={salesNotes[pid] ?? String(p.admin_notes || '')}
                              onChange={(e) => setSalesNotes((prev) => ({ ...prev, [pid]: e.target.value }))}
                              placeholder="Motif / note modération..."
                              className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleReviewProduct(pid, 'VALIDE')}
                                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 text-white font-semibold"
                              >
                                Valider &amp; Publier
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewProduct(pid, 'REFUSE')}
                                className="min-h-[38px] px-4 rounded-xl bg-red-600 text-white font-semibold"
                              >
                                Refuser
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleCreateCategory}
                  className="lg:col-span-5 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#0057FF]" />
                    Ajouter une catégorie de vente
                  </h3>
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Nom de catégorie (ex. Beauté & Cosmétiques)"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Description courte..."
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <button type="submit" className="w-full min-h-[42px] rounded-xl bg-[#0057FF] text-white font-semibold">
                    Créer la catégorie
                  </button>
                </form>

                <div className="lg:col-span-7 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
                  <h3 className="font-display text-sm font-bold">
                    Catégories actives ({salesData.categories.length})
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {salesData.categories.map((cat) => (
                      <div key={String(cat.id)} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">{String(cat.name)}</p>
                          <p className="text-slate-500">{String(cat.description || '')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(String(cat.id))}
                          className="p-2 text-slate-400 hover:text-red-500"
                          aria-label="Supprimer catégorie"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Lightbox pour inspecter factures, CNI et photos produits */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-2xl w-full bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <p className="font-display text-sm font-bold text-[#07142E] dark:text-white">
                {lightboxImage.title}
              </p>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Fermer l'aperçu"
                className="min-h-[34px] min-w-[34px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
