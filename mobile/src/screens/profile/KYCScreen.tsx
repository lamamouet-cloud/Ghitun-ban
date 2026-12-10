import React, { useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft, Camera, CheckCircle, ShieldCheck } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';
import { COLORS } from '../../constants/colors';
import { useWalletStore } from '../../store/useWalletStore';

interface KYCScreenProps {
  onBack: () => void;
}

export function KYCScreen({ onBack }: KYCScreenProps) {
  const systemScheme = useColorScheme();
  const { user, submitKYC, preferences } = useWalletStore();
  const isDark = preferences.themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? COLORS.dark : COLORS.light;

  const [frontImageUri, setFrontImageUri] = useState<string | null>(null);
  const [backImageUri, setBackImageUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pickImage = async (target: 'FRONT' | 'BACK' | 'SELFIE') => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission requise', 'Autorisez la caméra pour capturer votre pièce d’identité.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: target === 'SELFIE' ? [1, 1] : [16, 10],
        quality: 0.8,
        cameraType: target === 'SELFIE' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uri = result.assets[0].uri;
        if (target === 'FRONT') setFrontImageUri(uri);
        else if (target === 'BACK') setBackImageUri(uri);
        else setSelfieUri(uri);
      }
    } catch {
      Alert.alert('Erreur', 'Impossible d’ouvrir la caméra.');
    }
  };

  const handleSubmit = async () => {
    if (!frontImageUri || !backImageUri || !selfieUri) {
      Alert.alert('Dossier incomplet', 'Veuillez capturer le recto, le verso de votre pièce et votre selfie.');
      return;
    }

    setSubmitting(true);
    await submitKYC({
      idType: 'CNI_CI',
      documentNumber: 'CI-001928471',
      frontUri: frontImageUri,
      backUri: backImageUri,
      selfieUri,
      submittedAt: new Date().toISOString(),
      status: 'VERIFIED',
    });
    setSubmitting(false);

    Alert.alert(
      'Vérification KYC confirmée',
      'Votre compte est désormais certifié Niveau 2. Vos plafonds journaliers ont été rehaussés à 2 000 000 FCFA.',
      [{ text: 'Super !', onPress: onBack }]
    );
  };

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Vérification d’identité (KYC)</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.infoBanner, { backgroundColor: colors.cardSecondary }]}>
          <ShieldCheck size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.infoTitle, { color: colors.text }]}>Passez au Niveau 2</Text>
            <Text style={[styles.infoSub, { color: colors.textSecondary }]}>
              Débloquez des plafonds jusqu’à 2 000 000 FCFA/jour en photographiant votre CNI ivoirienne ou Passeport.
            </Text>
          </View>
        </View>

        {/* 1. Pièce d'identité Recto */}
        <View style={styles.stepBox}>
          <Text style={[styles.stepLabel, { color: colors.text }]}>1. Recto de la pièce d'identité</Text>
          <TouchableOpacity
            style={[styles.uploadBox, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => pickImage('FRONT')}
          >
            {frontImageUri ? (
              <Image source={{ uri: frontImageUri }} style={styles.previewImage} resizeMode="cover" />
            ) : (
              <View style={styles.placeholderBox}>
                <Camera size={26} color={colors.primary} />
                <Text style={[styles.uploadText, { color: colors.textSecondary }]}>
                  Prendre en photo le Recto
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* 2. Pièce d'identité Verso */}
        <View style={styles.stepBox}>
          <Text style={[styles.stepLabel, { color: colors.text }]}>2. Verso de la pièce d'identité</Text>
          <TouchableOpacity
            style={[styles.uploadBox, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => pickImage('BACK')}
          >
            {backImageUri ? (
              <Image source={{ uri: backImageUri }} style={styles.previewImage} resizeMode="cover" />
            ) : (
              <View style={styles.placeholderBox}>
                <Camera size={26} color={colors.primary} />
                <Text style={[styles.uploadText, { color: colors.textSecondary }]}>
                  Prendre en photo le Verso
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* 3. Selfie en direct */}
        <View style={styles.stepBox}>
          <Text style={[styles.stepLabel, { color: colors.text }]}>3. Selfie en direct (Liveness)</Text>
          <TouchableOpacity
            style={[styles.uploadBox, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => pickImage('SELFIE')}
          >
            {selfieUri ? (
              <Image source={{ uri: selfieUri }} style={styles.previewImage} resizeMode="cover" />
            ) : (
              <View style={styles.placeholderBox}>
                <Camera size={26} color={colors.primary} />
                <Text style={[styles.uploadText, { color: colors.textSecondary }]}>
                  Prendre un Selfie
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[
            styles.submitBtn,
            {
              backgroundColor:
                frontImageUri && backImageUri && selfieUri ? colors.primary : colors.cardSecondary,
            },
          ]}
          onPress={handleSubmit}
          disabled={!frontImageUri || !backImageUri || !selfieUri || submitting}
        >
          <Text
            style={[
              styles.submitBtnText,
              { color: frontImageUri && backImageUri && selfieUri ? '#FFFFFF' : colors.textMuted },
            ]}
          >
            {submitting ? 'Vérification en cours...' : 'Soumettre le dossier KYC'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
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
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 18,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  infoSub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  stepBox: {
    gap: 8,
  },
  stepLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  uploadBox: {
    height: 140,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderBox: {
    alignItems: 'center',
    gap: 8,
  },
  uploadText: {
    fontSize: 13,
    fontWeight: '600',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
