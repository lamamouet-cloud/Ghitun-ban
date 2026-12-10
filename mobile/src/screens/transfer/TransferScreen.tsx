import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import { ArrowLeft, Users, CheckCircle, ShieldCheck, Share2 } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { NumericKeypad } from '../../components/NumericKeypad';
import { COLORS } from '../../constants/colors';
import { ContactsService, MobileContact } from '../../services/contacts';
import { ReceiptService } from '../../services/receiptGenerator';
import { useWalletStore } from '../../store/useWalletStore';
import { Transaction } from '../../types';
import { formatFCFA, validateIvorianPhone } from '../../utils/formatters';

interface TransferScreenProps {
  onBack: () => void;
}

export function TransferScreen({ onBack }: TransferScreenProps) {
  const systemScheme = useColorScheme();
  const { wallet, executeTransfer, preferences, loginWithBiometrics } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [rawPhone, setRawPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Contacts natifs
  const [contactsModalVisible, setContactsModalVisible] = useState(false);
  const [deviceContacts, setDeviceContacts] = useState<MobileContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);

  // Étape PIN de validation
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');

  // Résultat réussi
  const [completedTx, setCompletedTx] = useState<Transaction | null>(null);

  const phoneCheck = validateIvorianPhone(rawPhone);
  const amount = Number(amountStr) || 0;
  const fee = Math.round(amount * 0.01); // 1 % exact
  const totalDebit = amount + fee;
  const hasSufficientBalance = wallet.balance >= totalDebit;

  const openContacts = async () => {
    setLoadingContacts(true);
    setContactsModalVisible(true);
    const res = await ContactsService.getDeviceContacts();
    setLoadingContacts(false);
    if (res.permissionGranted) {
      setDeviceContacts(res.contacts);
    } else {
      Alert.alert('Accès aux contacts', res.error || 'Permission refusée.');
      setContactsModalVisible(false);
    }
  };

  const selectContact = (c: MobileContact) => {
    setRawPhone(c.phone.replace('+225', ''));
    setRecipientName(c.name);
    setContactsModalVisible(false);
  };

  const handleInitiateTransfer = () => {
    setErrorMsg('');
    if (!phoneCheck.isValid) {
      setErrorMsg('Veuillez entrer un numéro de destinataire ivoirien valide.');
      return;
    }
    if (amount < 100) {
      setErrorMsg('Montant minimum : 100 FCFA.');
      return;
    }
    if (!hasSufficientBalance) {
      setErrorMsg(`Solde insuffisant (${formatFCFA(wallet.balance)} disponibles pour ${formatFCFA(totalDebit)} requis).`);
      return;
    }

    // Ouvrir modal de signature PIN
    setEnteredPin('');
    setPinModalVisible(true);
  };

  const handlePinDigit = (d: string) => {
    if (enteredPin.length < 4) {
      const nextPin = enteredPin + d;
      setEnteredPin(nextPin);
      if (nextPin.length === 4) {
        void finalizeTransfer(nextPin);
      }
    }
  };

  const finalizeTransfer = async (pinCode: string) => {
    const loginRes = await useWalletStore.getState().loginWithPin(pinCode);
    if (!loginRes.success) {
      Alert.alert('Code PIN invalide', 'Le code PIN saisi est incorrect.');
      setEnteredPin('');
      return;
    }

    setPinModalVisible(false);

    const res = await executeTransfer({
      recipientPhone: phoneCheck.normalized,
      recipientName: recipientName.trim() || `Destinataire ${phoneCheck.display}`,
      amount,
      description: description.trim() || 'Transfert RAHIM MONEY',
    });

    if (res.success && res.transaction) {
      setCompletedTx(res.transaction);
    } else {
      Alert.alert('Échec du transfert', res.error || 'Une erreur est survenue.');
    }
  };

  const handleBiometricSignature = async () => {
    const res = await loginWithBiometrics();
    if (res.success) {
      setPinModalVisible(false);
      const transferRes = await executeTransfer({
        recipientPhone: phoneCheck.normalized,
        recipientName: recipientName.trim() || `Destinataire ${phoneCheck.display}`,
        amount,
        description: description.trim() || 'Transfert RAHIM MONEY',
      });
      if (transferRes.success && transferRes.transaction) {
        setCompletedTx(transferRes.transaction);
      }
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Nouveau transfert</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.body}>
        {/* Destinataire */}
        <View style={styles.inputGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Destinataire (+225)</Text>
            <TouchableOpacity onPress={openContacts} style={styles.contactBtn}>
              <Users size={16} color={colors.primary} />
              <Text style={[styles.contactBtnText, { color: colors.primary }]}>Répertoire</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              style={[styles.textInput, { color: colors.text }]}
              placeholder="Numéro ivoirien (01, 05, 07...)"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              value={rawPhone}
              onChangeText={(t) => {
                setErrorMsg('');
                setRawPhone(t);
              }}
            />
          </View>

          {phoneCheck.isValid && (
            <View style={styles.detectedRow}>
              <CheckCircle size={14} color="#10B981" />
              <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                Numéro valide : {phoneCheck.display} ({phoneCheck.operator})
              </Text>
            </View>
          )}
        </View>

        {/* Montant & Frais en direct */}
        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Montant à envoyer</Text>
          <View style={[styles.inputBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              style={[styles.textInput, { color: colors.text, fontSize: 20, fontWeight: '800' }]}
              placeholder="0"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              value={amountStr}
              onChangeText={(t) => {
                setErrorMsg('');
                setAmountStr(t);
              }}
            />
            <Text style={[styles.currencyLabel, { color: colors.primary }]}>FCFA</Text>
          </View>

          {/* Calcul mathématique exact des frais de 1% */}
          {amount > 0 && (
            <View style={[styles.feeCard, { backgroundColor: colors.cardSecondary }]}>
              <View style={styles.feeRow}>
                <Text style={[styles.feeLabel, { color: colors.textSecondary }]}>Montant envoyé</Text>
                <Text style={[styles.feeVal, { color: colors.text }]}>{formatFCFA(amount)}</Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={[styles.feeLabel, { color: colors.textSecondary }]}>Frais de transfert (1%)</Text>
                <Text style={[styles.feeVal, { color: colors.text }]}>{formatFCFA(fee)}</Text>
              </View>
              <View style={[styles.feeRow, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }]}>
                <Text style={[styles.feeLabel, { fontWeight: '700', color: colors.text }]}>Total débité</Text>
                <Text style={[styles.feeVal, { fontWeight: '900', color: colors.primary }]}>
                  {formatFCFA(totalDebit)}
                </Text>
              </View>
            </View>
          )}
        </View>

        {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: phoneCheck.isValid && amount > 0 && hasSufficientBalance ? colors.primary : colors.cardSecondary },
          ]}
          onPress={handleInitiateTransfer}
          disabled={!phoneCheck.isValid || amount <= 0 || !hasSufficientBalance}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.submitBtnText,
              { color: phoneCheck.isValid && amount > 0 && hasSufficientBalance ? '#FFFFFF' : colors.textMuted },
            ]}
          >
            Valider le transfert ({formatFCFA(totalDebit)})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Modal Contacts Répertoire */}
      <Modal visible={contactsModalVisible} animationType="slide">
        <ScreenContainer>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => setContactsModalVisible(false)} style={styles.backBtn}>
              <ArrowLeft size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>Contacts du téléphone</Text>
            <View style={{ width: 22 }} />
          </View>

          {loadingContacts ? (
            <Text style={{ textAlign: 'center', marginTop: 40, color: colors.textSecondary }}>
              Chargement des contacts...
            </Text>
          ) : (
            <FlatList
              data={deviceContacts}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.contactRow, { borderBottomColor: colors.border }]}
                  onPress={() => selectContact(item)}
                >
                  <Text style={[styles.contactName, { color: colors.text }]}>{item.name}</Text>
                  <Text style={[styles.contactPhone, { color: colors.textSecondary }]}>
                    {item.displayPhone} {item.operator ? `· ${item.operator}` : ''}
                  </Text>
                </TouchableOpacity>
              )}
              contentContainerStyle={{ paddingHorizontal: 16 }}
            />
          )}
        </ScreenContainer>
      </Modal>

      {/* Modal Signature PIN / Biométrie */}
      <Modal visible={pinModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.pinModalContent, { backgroundColor: colors.card }]}>
            <ShieldCheck size={36} color={colors.primary} />
            <Text style={[styles.pinTitle, { color: colors.text }]}>Confirmer le transfert</Text>
            <Text style={[styles.pinSubtitle, { color: colors.textSecondary }]}>
              Entrez votre code PIN pour transférer {formatFCFA(amount)} (+ {formatFCFA(fee)} frais).
            </Text>

            <NumericKeypad
              pinValue={enteredPin}
              onDigitPress={handlePinDigit}
              onDeletePress={() => setEnteredPin((p) => p.slice(0, -1))}
              onBiometricPress={handleBiometricSignature}
              showBiometrics={preferences.biometricsEnabled}
            />

            <TouchableOpacity onPress={() => setPinModalVisible(false)} style={{ marginTop: 12 }}>
              <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Succès & Reçu Partageable */}
      <Modal visible={Boolean(completedTx)} animationType="slide">
        <ScreenContainer>
          {completedTx && (
            <View style={styles.successContainer}>
              <CheckCircle size={64} color="#10B981" />
              <Text style={[styles.successTitle, { color: colors.text }]}>Transfert Réussi !</Text>
              <Text style={[styles.successAmount, { color: colors.primary }]}>
                {formatFCFA(completedTx.amount)}
              </Text>
              <Text style={[styles.successSubtitle, { color: colors.textSecondary }]}>
                Vers {completedTx.recipientName} ({completedTx.recipientPhone})
              </Text>

              <View style={[styles.summaryBox, { backgroundColor: colors.cardSecondary }]}>
                <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                  Réf. Bancaire : <Text style={{ fontWeight: '700', color: colors.text }}>{completedTx.reference}</Text>
                </Text>
                <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 4 }}>
                  Total débité : <Text style={{ fontWeight: '800', color: colors.text }}>{formatFCFA(completedTx.totalAmount)}</Text>
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.shareReceiptBtn, { backgroundColor: colors.primary }]}
                onPress={() => ReceiptService.shareReceiptPdf(completedTx)}
              >
                <Share2 size={18} color="#FFFFFF" />
                <Text style={styles.shareReceiptText}>Télécharger / Partager le reçu</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={onBack} style={styles.doneBtn}>
                <Text style={[styles.doneBtnText, { color: colors.text }]}>Retour à l'accueil</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScreenContainer>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    padding: 6,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  body: {
    padding: 16,
    gap: 16,
  },
  inputGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  contactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  contactBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inputBox: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  currencyLabel: {
    fontSize: 14,
    fontWeight: '800',
  },
  detectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  feeCard: {
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
    gap: 6,
  },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  feeLabel: {
    fontSize: 12,
  },
  feeVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  error: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  contactRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  contactName: {
    fontSize: 15,
    fontWeight: '700',
  },
  contactPhone: {
    fontSize: 13,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pinModalContent: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  pinTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 8,
  },
  pinSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  successContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '900',
    marginTop: 16,
  },
  successAmount: {
    fontSize: 36,
    fontWeight: '900',
    marginVertical: 8,
  },
  successSubtitle: {
    fontSize: 14,
    textAlign: 'center',
  },
  summaryBox: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    marginVertical: 24,
  },
  shareReceiptBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  shareReceiptText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  doneBtn: {
    marginTop: 16,
    padding: 12,
  },
  doneBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
