import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, Alert } from 'react-native';
import { Camera, CameraView } from 'expo-camera';
import { X, Zap, Camera as CameraIcon } from 'lucide-react-native';
import { ScreenContainer } from '../../components/ScreenContainer';

interface QRScannerScreenProps {
  onClose: () => void;
  onCodeScanned: (data: string) => void;
}

export function QRScannerScreen({ onClose, onCodeScanned }: QRScannerScreenProps) {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned] = useState(false);

  useEffect(() => {
    const requestCameraPermission = async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    };
    void requestCameraPermission();
  }, []);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (scanned) return;
    setScanned(true);

    try {
      onCodeScanned(data);
    } catch {
      Alert.alert('QR Code détecté', data, [{ text: 'OK', onPress: () => setScanned(false) }]);
    }
  };

  if (hasPermission === null) {
    return (
      <ScreenContainer>
        <View style={styles.centerContainer}>
          <Text style={styles.infoText}>Demande d'autorisation de la caméra...</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (hasPermission === false) {
    return (
      <ScreenContainer>
        <View style={styles.centerContainer}>
          <CameraIcon size={48} color="#94A3B8" />
          <Text style={styles.deniedText}>Accès à la caméra refusé</Text>
          <Text style={styles.deniedSubtitle}>
            Veuillez autoriser la caméra dans les paramètres de votre téléphone pour scanner les QR codes marchands.
          </Text>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Fermer</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        barcodeScannerSettings={{
          barcodeTypes: ['qr'],
        }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
      />

      {/* Masque visuel du viseur */}
      <View style={styles.overlay}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <X size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.scannerTitle}>Scanner un QR Code</Text>
          <View style={{ width: 26 }} />
        </View>

        <View style={styles.targetFrame}>
          <View style={styles.cornerTL} />
          <View style={styles.cornerTR} />
          <View style={styles.cornerBL} />
          <View style={styles.cornerBR} />
        </View>

        <View style={styles.hintContainer}>
          <Text style={styles.hintText}>
            Pointez votre appareil vers le QR code d'un marchand ou d'un utilisateur RAHIM MONEY
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  infoText: {
    fontSize: 14,
    color: '#64748B',
  },
  deniedText: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 16,
    color: '#0F172A',
  },
  deniedSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 18,
  },
  closeBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#1E60FF',
    borderRadius: 14,
  },
  closeBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 40,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  iconBtn: {
    padding: 8,
  },
  scannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  targetFrame: {
    width: 250,
    height: 250,
    position: 'relative',
  },
  cornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 30,
    height: 30,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#00D287',
  },
  cornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 30,
    height: 30,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#00D287',
  },
  cornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 30,
    height: 30,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#00D287',
  },
  cornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#00D287',
  },
  hintContainer: {
    paddingHorizontal: 30,
  },
  hintText: {
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
