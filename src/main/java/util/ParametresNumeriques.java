package util;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Retour du 03/12/2026 : un parametre qui porte un nombre (montant, nombre de tickets, duree, seuil, mesure) n'est pas
 * un interrupteur, meme quand il vaut 0 ou 1. L'ecran « Gestion des parametrages » n'affiche pas d'interrupteur pour
 * lui et le serveur en refuse la bascule : sa valeur se saisit au crayon.
 * <p>
 * Reconnu par sa cle : la liste ci-dessous (releve des parametres numeriques de la base, valeurs et descriptions), les
 * plafonds du ticket monnaie, et les cles qui finissent par une unite (_JOURS, _MOIS, _MM, _MIN, _MS, _POURCENT...).
 * Les interrupteurs (_ACTIF, _ENABLED, KEY_ACTIVATE_..., KEY_CONNEXION_BADGE_PIN...) n'en font jamais partie.
 */
public final class ParametresNumeriques {

    private static final Set<String> CLES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            /* nombres de tickets imprimes */
            "KEY_NOMBRE_TICKETS_VNO", "KEY_NOMBRE_TICKETS_AVOIR", "KEY_NOMBRE_TICKET_OTHER_ESPECE", "KEY_TICKET_COUNT",
            "KEY_TICKET_COUNTMVT", "BREAKING_TICKET_Z", "KEY_TAILLE_NOM_OFFICINE_TICKET",
            "KEY_TICKET_PRODUITS_PAR_PAGE",
            /* seuils, ecarts, tolerances, montants */
            "KEY_CORRESPONDANCE_SEUIL_ECART_PRIX", "KEY_POINTAGE_BL_TOLERANCE", "KEY_INDICE_SECURITY",
            "KEY_MAX_PRICE_POURCENT_VENTE", "KEY_MAX_PRICE_POURCENT_VENTE_SEND_SMS", "KEY_MAX_VALUE_INVENTAIRE",
            "KEY_MAX_VALUE_VENTE", "KEY_MDP_LONGUEUR_MIN", "KEY_MOVEMENT_FALSE_VALUE", "KEY_OBJECTIF_TAUX_MARGE",
            "KEY_OBJECTIF_TAUX_MARQUE", "KEY_OBJECTIF_TAUX_PEREMPTION", "KEY_TAUX_CODE_TABLEAU", "KEY_TVA_VALUE",
            "KEY_AVIS_MAX_HEURE", "KEY_JOURNAL_ALERTE_ANNULATIONS", "KEY_PREVISION_ECART_ABERRANT",
            "KEY_PREVISION_PRIX_ECART", "KEY_PREVISION_SEUIL_PEU_FIABLE", "KEY_PREVISION_RUPTURE_MOIS_VENTE",
            "KEY_PREVISION_RUPTURE_QTE_MIN", "KEY_RAPPEL_HABITUDE_ECART_MAX", "KEY_RAPPEL_HABITUDE_MIN_ACHATS",
            "KEY_RH_TOLERANCE_RETARD", "KEY_RH_JOURNEE_MAX", "KEY_CAMPAGNE_DELAI_REPONSE", "KEY_DAY_STOCK",
            "KEY_DELAI_REAPPRO", "KEY_MONTH_PERIME", "KEY_SIZE_ORDER_NUMBER", "KEY_INTERVAL_SEND_NOTIFICATION_VALUE",
            "KEY_HEURE_ENVOI_SMS_RECAP_ACTIVITE", "KEY_ETIQUETTE_NB_COLONNES", "KEY_ETIQUETTE_NB_LIGNES",
            "FICHE_ARTICLE_NB_ICONES", "ABC_RECLASS_NB_MOIS", "Q1", "Q2", "Q3", "SUPPORT_AUTO_TICKET_SEUIL",
            "SUPPORT_DB_LOCK_WAITS", "SUPPORT_SERVEUR_POSTES", "SUPPORT_RETENTION_ERROR", "SUPPORT_RETENTION_FATAL",
            "SUPPORT_RETENTION_INFO", "SUPPORT_RETENTION_WARN", "KEY_RISQUE_JOURS_RUPTURE_FOURNISSEUR",
            "KEY_VALORISATION_PDF_MOIS_CONSERVES", "KEY_PREVISION_JOURS_EN_COURS", "KEY_PREVISION_MOIS_TEST",
            "KEY_PREVISION_PLAFOND_COUVERTURE", "KEY_RECEPTION_MOIS_PEREMPTION_COURTE",
            /* duree des toasts en secondes (0 = jusqu'a la fermeture, 1 = une seconde : jamais un interrupteur) */
            "KEY_NOTIFICATION_DUREE_TOAST",
            /* codes et numeros (jamais des interrupteurs) */
            "KEY_AVIS_PORT_PUBLIC", "KEY_CODE_EMETTEUR", "KEY_CODE_FACTURE", "KEY_INDICATIF_PAYS",
            "KEY_PREFIXE_CIP_INTERNE", "KEY_TVA_ACCOUNT", "KEY_VALORISATION_RESERVE_DEPUIS", "SMS_DEFAULT_EXPEDITEUR",
            "str_Branch_Code", "last_transaction_id")));

    /** Unites en fin de cle : la valeur est une quantite (duree, mesure, pourcentage, taille). */
    private static final String[] UNITES = { "_JOURS", "_J", "_MOIS", "_MM", "_MIN", "_MINUTES", "_SEC", "_SECONDS",
            "_MS", "_H", "_HEURES", "_POURCENT", "_PCT", "_M", "_MB", "_S" };

    private ParametresNumeriques() {
    }

    public static boolean estNumerique(String cle) {
        if (cle == null || cle.isEmpty()) {
            return false;
        }
        if (CLES.contains(cle) || cle.startsWith("KEY_TICKET_MONNAIE_PLAFOND")) {
            return true;
        }
        for (String u : UNITES) {
            if (cle.endsWith(u)) {
                return true;
            }
        }
        return false;
    }
}
