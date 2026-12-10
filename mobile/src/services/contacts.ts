import * as Contacts from 'expo-contacts';
import { validateIvorianPhone } from '../utils/formatters';

export interface MobileContact {
  id: string;
  name: string;
  phone: string; // Format +225...
  displayPhone: string;
  operator: string | null;
}

export const ContactsService = {
  /**
   * Demande la permission d'accès au répertoire et charge les contacts
   */
  async getDeviceContacts(): Promise<{
    permissionGranted: boolean;
    contacts: MobileContact[];
    error?: string;
  }> {
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        return {
          permissionGranted: false,
          contacts: [],
          error: 'Permission d’accès aux contacts refusée.',
        };
      }

      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name],
        sort: Contacts.SortTypes.FirstName,
      });

      const validContacts: MobileContact[] = [];

      if (data && data.length > 0) {
        for (const item of data) {
          if (!item.phoneNumbers || item.phoneNumbers.length === 0) continue;

          for (const p of item.phoneNumbers) {
            if (!p.number) continue;
            const validation = validateIvorianPhone(p.number);
            if (validation.isValid) {
              validContacts.push({
                id: item.id || Math.random().toString(),
                name: item.name || `${item.firstName || ''} ${item.lastName || ''}`.trim() || 'Contact',
                phone: validation.normalized,
                displayPhone: validation.display,
                operator: validation.operator,
              });
              break; // Premier numéro ivoirien valide par contact
            }
          }
        }
      }

      return {
        permissionGranted: true,
        contacts: validContacts,
      };
    } catch (err) {
      return {
        permissionGranted: false,
        contacts: [],
        error: err instanceof Error ? err.message : 'Erreur chargement contacts.',
      };
    }
  },
};
