import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  Moon,
  Phone,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import {
  confirmClientPasswordReset,
  loginUserAccount,
  logoutUserAccount,
  registerUserAccount,
  requestClientPasswordReset,
  resendUserAuthCode,
  savePhoneAndPinSetup,
  verifyUserAuthCode,
} from '../services/coreData';
import type { UserPrivateProfile, UserPrivateSecurity } from '../types/rahim';
import { RahimLogo } from './RahimLogo';
import { PinPadModal } from './PinPadModal';
import { ShareAppModal } from './ShareAppModal';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthOnboardingProps {
  currentUserId: string | null;
  currentUserEmail?: string;
  profile: UserPrivateProfile | null;
  security: UserPrivateSecurity | null;
  darkMode: boolean;
  onToggleDark: () => void;
  onSetupComplete: () => Promise<void>;
  onOpenAdmin?: () => void;
}

export function AuthOnboarding({
  currentUserId,
  currentUserEmail,
  profile,
  security,
  darkMode,
  onToggleDark,
  onSetupComplete,
  onOpenAdmin,
}: AuthOnboardingProps) {
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // 6-8 digit System Auto Validation Code state
  const [authChallengeId, setAuthChallengeId] = useState('');
  const [authCodeLength, setAuthCodeLength] = useState(6);
  const [receivedAuthCode, setReceivedAuthCode] = useState('');
  const [authCodeInput, setAuthCodeInput] = useState('');
  const [authAccountHint, setAuthAccountHint] = useState('');

  // Forgot Password state
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotChallengeId, setForgotChallengeId] = useState('');
  const [forgotCodeLength, setForgotCodeLength] = useState(6);
  const [forgotReceivedCode, setForgotReceivedCode] = useState('');
  const [forgotCodeInput, setForgotCodeInput] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');

  // OTP + Phone Enrollment state
  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [lastName, setLastName] = useState(profile?.lastName || '');
  const [city, setCity] = useState(profile?.city || 'Abidjan');
  const [phone, setPhone] = useState(profile?.phone || '+225 07 ');
  const [challengeId, setChallengeId] = useState('');
  const [previewOtp, setPreviewOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(Boolean(security?.phoneVerified));
  const [verifiedPhone, setVerifiedPhone] = useState(profile?.phone || '');
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [stepMsg, setStepMsg] = useState('');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfo('');
    setAuthLoading(true);
    try {
      const challenge =
        authMode === 'register'
          ? await registerUserAccount({
              email,
              password,
              firstName: firstName.trim() || 'Client',
              lastName: lastName.trim() || 'RAHIM',
              city: city.trim() || 'Abidjan',
            })
          : await loginUserAccount({ email, password });

      setAuthChallengeId(challenge.challengeId);
      setAuthCodeLength(challenge.codeLength);
      setReceivedAuthCode(challenge.verificationCode);
      setAuthCodeInput(challenge.verificationCode);
      setAuthAccountHint(challenge.accountHint || email);
      setAuthInfo(
        `Code système à ${challenge.codeLength} chiffres généré et envoyé automatiquement : ${challenge.verificationCode}`
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur d’authentification.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyAuthCode = async (e?: React.FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      await verifyUserAuthCode({
        challengeId: authChallengeId,
        code: (overrideCode || authCodeInput).trim(),
      });
      setAuthChallengeId('');
      setReceivedAuthCode('');
      await onSetupComplete();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Code de validation invalide.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendAuthCode = async () => {
    if (!authChallengeId) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      const next = await resendUserAuthCode(authChallengeId);
      setAuthChallengeId(next.challengeId);
      setAuthCodeLength(next.codeLength);
      setReceivedAuthCode(next.verificationCode);
      setAuthCodeInput(next.verificationCode);
      setAuthInfo(`Nouveau code à ${next.codeLength} chiffres envoyé : ${next.verificationCode}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Impossible de renvoyer le code.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfo('');
    setAuthLoading(true);
    try {
      const res = await requestClientPasswordReset(forgotIdentifier);
      setForgotChallengeId(res.challengeId);
      setForgotCodeLength(res.codeLength);
      setForgotReceivedCode(res.verificationCode);
      setForgotCodeInput(res.verificationCode);
      setAuthInfo(`Code de récupération (${res.codeLength} chiffres) envoyé : ${res.verificationCode}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Compte introuvable.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      await confirmClientPasswordReset({
        challengeId: forgotChallengeId,
        code: forgotCodeInput,
        newPassword: forgotNewPassword,
      });
      setForgotChallengeId('');
      setForgotReceivedCode('');
      setForgotCodeInput('');
      setForgotNewPassword('');
      setAuthMode('login');
      setAuthInfo('Mot de passe réinitialisé avec succès. Connectez-vous maintenant.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Échec réinitialisation.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setStepMsg('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{
        challengeId: string;
        normalizedPhone: string;
        operatorHint: string;
        previewOtp?: string;
      }>('/api/security/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setChallengeId(res.challengeId);
      setVerifiedPhone(res.normalizedPhone);
      setPreviewOtp(res.previewOtp || '');
      setStepMsg(`Code OTP généré pour ${res.normalizedPhone} (${res.operatorHint}).`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur OTP.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ verified: boolean; phone: string }>('/api/security/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeId, code: otpInput }),
      });
      if (res.verified) {
        setPhoneVerified(true);
        setVerifiedPhone(res.phone);
        setPinModalOpen(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Code OTP invalide.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePinCreated = async (res: { pinHash: string; pinLength: number }) => {
    if (!currentUserId) return;
    setPinModalOpen(false);
    setAuthLoading(true);
    try {
      await savePhoneAndPinSetup({
        uid: currentUserId,
        phone: verifiedPhone || phone,
        pinHash: res.pinHash,
        pinLength: res.pinLength,
        firstName: firstName.trim() || profile?.firstName || 'Client',
        lastName: lastName.trim() || profile?.lastName || 'RAHIM',
        city: city.trim() || profile?.city || 'Abidjan',
      });
      await onSetupComplete();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur sauvegarde profil.');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#040B1A] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
        <RahimLogo size={36} />
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton
            label="Télécharger"
            className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          />
          <a
            href="/decouvrir"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white text-xs font-semibold inline-flex items-center gap-2 hover:border-[#0057FF] transition-colors whitespace-nowrap"
          >
            <Globe className="w-4 h-4 text-[#0057FF] shrink-0" />
            <span>Vitrine publique</span>
          </a>
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Partager l&apos;App</span>
          </button>
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white text-xs font-semibold inline-flex items-center gap-2 hover:border-[#0057FF] transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#0057FF]" />
              <span>Administration</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Basculer thème clair ou sombre"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#07142E] text-white rounded-3xl overflow-hidden border border-slate-800">
          <div className="relative h-56 sm:h-64 overflow-hidden">
            <img
              src="/src/assets/images/rahim_brand_banner_1796712603856.jpg"
              alt="Horizon financier d'Abidjan Plateau"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07142E] via-[#07142E]/40 to-transparent" />
          </div>

          <div className="p-7 sm:p-9 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wider text-[#60A5FA]">
                CÔTE D’IVOIRE · ESPACE UEMOA · FCFA (XOF)
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight text-balance">
                La finance mobile claire, rapide et conforme.
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
                Architecture 100 % autonome avec backend PostgreSQL, grand livre comptable en partie double, Coffre d’épargne et interopérabilité PI-SPI UEMOA.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/10 text-xs">
              <div className="space-y-1">
                <ShieldCheck className="w-5 h-5 text-[#60A5FA]" />
                <p className="font-semibold text-white">Sécurité scrypt</p>
                <p className="text-slate-400">Sessions serveur & PIN verrouillé après 5 échecs</p>
              </div>
              <div className="space-y-1">
                <Smartphone className="w-5 h-5 text-[#60A5FA]" />
                <p className="font-semibold text-white">Interopérabilité UEMOA</p>
                <p className="text-slate-400">Prêt PI-SPI BCEAO & Mobile Money</p>
              </div>
              <div className="space-y-1">
                <Lock className="w-5 h-5 text-[#60A5FA]" />
                <p className="font-semibold text-white">Conformité stricte</p>
                <p className="text-slate-400">Aucun faux solde affiché comme argent réel</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0B1730] border border-slate-200 dark:border-slate-800 rounded-3xl p-7 sm:p-10 flex flex-col justify-center space-y-6">
          {!currentUserId ? (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold text-[#07142E] dark:text-white">
                  {authMode === 'register'
                    ? 'Créer un compte RAHIM MONEY'
                    : authMode === 'forgot'
                      ? 'Récupérer mon mot de passe'
                      : 'Connexion RAHIM MONEY'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Validation automatique par code système à 6–8 chiffres · Comptes protégés à vie contre toute suppression.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthChallengeId('');
                    setAuthError('');
                    setAuthInfo('');
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    authMode === 'register'
                      ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Nouveau compte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthChallengeId('');
                    setAuthError('');
                    setAuthInfo('');
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    authMode === 'login'
                      ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Déjà inscrit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('forgot');
                    setAuthChallengeId('');
                    setAuthError('');
                    setAuthInfo('');
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    authMode === 'forgot'
                      ? 'bg-white dark:bg-[#0B1730] text-[#07142E] dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Mot de passe oublié
                </button>
              </div>

              {authError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {authError}
                </div>
              )}
              {authInfo && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                  {authInfo}
                </div>
              )}

              {authChallengeId ? (
                <form onSubmit={(e) => void handleVerifyAuthCode(e)} className="space-y-4">
                  <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 space-y-2">
                    <p className="text-xs font-bold text-[#0057FF] dark:text-[#60A5FA]">
                      CODE D’AUTHENTIFICATION AUTOMATIQUE ({authCodeLength} CHIFFRES)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Compte : <strong>{authAccountHint}</strong>
                    </p>
                    <p className="font-mono text-2xl font-extrabold tracking-widest text-[#07142E] dark:text-white tabular-nums">
                      {receivedAuthCode}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Code reçu automatiquement par le système. Validez ci-dessous pour ouvrir votre session permanente.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Confirmer le code ({authCodeLength} chiffres)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      required
                      value={authCodeInput}
                      onChange={(e) => setAuthCodeInput(e.target.value.replace(/\D/g, ''))}
                      className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-lg tracking-widest text-[#07142E] dark:text-white tabular-nums"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={authLoading || authCodeInput.length < 6}
                      className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{authLoading ? 'Validation...' : 'Valider automatiquement & Ouvrir'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => void handleResendAuthCode()}
                      className="min-h-[48px] px-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Nouveau code
                    </button>
                  </div>
                </form>
              ) : authMode === 'forgot' ? (
                !forgotChallengeId ? (
                  <form onSubmit={handleForgotRequest} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Adresse e-mail ou numéro de téléphone
                      </label>
                      <input
                        type="text"
                        required
                        value={forgotIdentifier}
                        onChange={(e) => setForgotIdentifier(e.target.value)}
                        placeholder="client@exemple.ci ou +225 07..."
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full min-h-[48px] rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white font-bold text-sm inline-flex items-center justify-center gap-2"
                    >
                      <KeyRound className="w-4 h-4" />
                      {authLoading ? 'Envoi...' : 'Recevoir un code de récupération (6–8 chiffres)'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleForgotResetConfirm} className="space-y-3.5">
                    <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs">
                      <p className="font-bold text-[#0057FF]">Code reçu ({forgotCodeLength} chiffres) :</p>
                      <p className="font-mono text-lg font-extrabold tracking-widest text-[#07142E] dark:text-white">
                        {forgotReceivedCode}
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Code de récupération
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        required
                        value={forgotCodeInput}
                        onChange={(e) => setForgotCodeInput(e.target.value.replace(/\D/g, ''))}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-base tracking-widest"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nouveau mot de passe (8 caractères min.)
                      </label>
                      <input
                        type="password"
                        minLength={8}
                        required
                        value={forgotNewPassword}
                        onChange={(e) => setForgotNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
                    >
                      {authLoading ? 'Enregistrement...' : 'Enregistrer le nouveau mot de passe'}
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                  {authMode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Prénom
                        </label>
                        <input
                          type="text"
                          required
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Kouadio"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Nom
                        </label>
                        <input
                          type="text"
                          required
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Konan"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Adresse e-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="client@exemple.ci"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Mot de passe (8 caractères min.)
                      </label>
                      {authMode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('forgot');
                            setForgotIdentifier(email);
                          }}
                          className="text-xs font-semibold text-[#0057FF] hover:underline"
                        >
                          Mot de passe oublié ?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#0057FF] hover:bg-[#0046D5] text-white font-semibold text-sm flex items-center justify-center gap-3 transition-colors disabled:opacity-60"
                  >
                    <span>
                      {authLoading
                        ? 'Traitement...'
                        : authMode === 'register'
                          ? 'Créer mon compte sécurisé'
                          : 'Se connecter'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <p className="font-semibold text-[#07142E] dark:text-slate-200">
                  Signaler un abus ou contacter le Service Client :
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="https://wa.me/2250712629007"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp : +225 0712629007
                  </a>
                  <a
                    href="mailto:serviceclientramone1T@gmail.com"
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[#07142E] dark:text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#0057FF]" />
                    serviceclientramone1T@gmail.com
                  </a>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0057FF] dark:text-[#60A5FA]">
                    ÉTAPE D’ACTIVATION SÉCURISÉE
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#07142E] dark:text-white">
                    Numéro ivoirien & Code PIN
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Compte : <span className="font-semibold">{currentUserEmail || profile?.email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void logoutUserAccount().then(() => onSetupComplete())}
                  className="text-xs text-slate-500 hover:text-red-500 font-semibold"
                >
                  Changer de compte
                </button>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {authError}
                </div>
              )}
              {stepMsg && (
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-[#0057FF] dark:text-blue-300 space-y-1">
                  <p>{stepMsg}</p>
                  {previewOtp && (
                    <p className="font-mono font-bold">
                      Code OTP (aperçu sans passerelle SMS) : {previewOtp}
                    </p>
                  )}
                </div>
              )}

              {!phoneVerified ? (
                <>
                  <form onSubmit={handleRequestOtp} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Numéro Mobile (+225)
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                          <input
                            type="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+225 07 00 00 00 00"
                            className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono text-[#07142E] dark:text-white tabular-nums"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Ville (Côte d’Ivoire)
                        </label>
                        <input
                          type="text"
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Abidjan"
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-[#07142E] dark:text-white"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full min-h-[46px] rounded-xl bg-[#07142E] dark:bg-[#0057FF] hover:opacity-95 text-white text-sm font-semibold transition-opacity"
                    >
                      {authLoading ? 'Envoi OTP...' : 'Envoyer le code de vérification OTP'}
                    </button>
                  </form>

                  {challengeId && (
                    <form onSubmit={handleVerifyOtp} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Saisissez le code OTP à 6 chiffres
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="123456"
                          className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-base tracking-widest text-[#07142E] dark:text-white tabular-nums"
                        />
                        <button
                          type="submit"
                          disabled={authLoading || otpInput.length !== 6}
                          className="min-h-[44px] px-5 rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold disabled:opacity-50"
                        >
                          Vérifier OTP
                        </button>
                      </div>
                    </form>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="text-xs">
                      <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                        Numéro vérifié : {verifiedPhone || profile?.phone}
                      </p>
                      <p className="text-emerald-700 dark:text-emerald-400">
                        Créez maintenant votre code secret PIN à 4 ou 6 chiffres.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPinModalOpen(true)}
                    className="w-full min-h-[48px] rounded-xl bg-[#0057FF] hover:bg-[#0046D5] text-white text-sm font-semibold"
                  >
                    Créer mon code secret PIN
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {currentUserId && (
        <PinPadModal
          open={pinModalOpen}
          mode="setup"
          title="Créer votre code PIN"
          subtitle="Protège vos transferts, retraits Coffre et carte"
          uid={currentUserId}
          security={security}
          onClose={() => setPinModalOpen(false)}
          onPinCreated={handlePinCreated}
        />
      )}

      <ShareAppModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
