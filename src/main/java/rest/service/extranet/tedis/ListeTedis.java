package rest.service.extranet.tedis;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Listes de l'onglet TEDIS, sur le site reconstruit (releve du 27/12). Memes listes, memes colonnes et meme ordre que
 * l'ancien site : les lignes deja gardees restent lisibles. Exceptions : « Public TTC » remplace « Public HT » dans les
 * promotions (seul prix public rendu), et « Référence » et « Statut » restent vides si TEDIS ne les rend plus.
 */
public enum ListeTedis {

    TEDIS_CATALOGUE("Produits", "Notre catalogue produits", Mode.CATALOGUE, "en_ligne_catalogue", null,
            Colonnes.catalogue(null)),
    TEDIS_MISES_EN_PLACE("Produits", "Nos mises en place", Mode.RUBRIQUE, "en_ligne_liste_produits_rubrique",
            "nouveaux", Colonnes.catalogue("MISE EN PLACE")),
    TEDIS_SORTIES_RUPTURE("Produits", "Nos sorties de rupture", Mode.RUBRIQUE, "en_ligne_liste_produits_rubrique",
            "reappro",
            Arrays.asList(Colonne.de("Date d'entrée", Genre.JOUR, "date"),
                    Colonne.de("Désignation", Genre.TEXTE, "designation"), Colonne.de("CIP", Genre.TEXTE, "cip1"),
                    Colonne.libre("EAN", Genre.TEXTE, "ean"), Colonne.libre("Famille", Genre.TEXTE, "famille"),
                    Colonne.libre("Nature", Genre.TEXTE, "nature"),
                    Colonne.libre("Laboratoire", Genre.TEXTE, "laboratoire"),
                    Colonne.de("Dispo", Genre.DISPO, "disponible"),
                    Colonne.de("Cession HT", Genre.MONTANT, "prix_cession_ht"),
                    Colonne.de("Public TTC", Genre.MONTANT, "prix_public_ttc"),
                    Colonne.libre("Colisage", Genre.MONTANT, "colisage"))),
    TEDIS_RECLAMATIONS("Réclamations", "Historique de vos réclamations", Mode.RECLAMATIONS, "en_ligne_reclamations",
            null,
            Arrays.asList(Colonne.de("Date", Genre.JOUR_FRANCAIS, "date"),
                    Colonne.de("N° Réclamation", Genre.TEXTE, "numero"), Colonne.de("Etape", Genre.TEXTE, "statut"),
                    Colonne.de("Total HT", Genre.MONTANT, "total_ht"),
                    Colonne.de("Remise", Genre.MONTANT, "total_remise"), Colonne.de("TVA", Genre.MONTANT, "total_tva"),
                    Colonne.de("Total TTC", Genre.MONTANT, "total_ttc"))),
    TEDIS_BL_QUINZAINE("Vos documents", "B.L.V par quinzaine", Mode.BL_QUINZAINE, "en_ligne_bl_quinzaine", "bons",
            Arrays.asList(Colonne.de("Date", Genre.JOUR, "date"), Colonne.de("Type", Genre.TEXTE, "type"),
                    Colonne.de("N° Document", Genre.TEXTE, "numero"), Colonne.de("Total HT", Genre.MONTANT, "total_ht"),
                    Colonne.de("Remise", Genre.MONTANT, "total_remise"), Colonne.de("TVA", Genre.MONTANT, "total_tva"),
                    Colonne.de("Total TTC", Genre.MONTANT, "total_ttc"))),
    TEDIS_FACTURES_QUINZAINE("Vos documents", "Facture de quinzaine", Mode.FACTURES_ANNEES, "en_ligne_releves", null,
            Arrays.asList(Colonne.de("Date", Genre.JOUR, "date"),
                    Colonne.de("N° Facture", Genre.TEXTE, "periode", "numero"),
                    Colonne.libre("P", Genre.OUI, "protocole"), Colonne.de("Total HT", Genre.MONTANT, "total_ht"),
                    Colonne.de("Remise", Genre.MONTANT, "total_remise"), Colonne.de("TVA", Genre.MONTANT, "total_tva"),
                    Colonne.de("Total TTC", Genre.MONTANT, "total_ttc"))),
    TEDIS_COMMANDES_ATTENTE("Commandes", "Commandes en attente", Mode.COMMANDES_ATTENTE,
            "en_ligne_commande_attente_detail", null,
            Arrays.asList(Colonne.de("Désignation", Genre.TEXTE, "designation"),
                    Colonne.de("Qté", Genre.MONTANT, "qte_commandee"),
                    Colonne.de("Cession HT", Genre.MONTANT, "prix_cession_ht"),
                    Colonne.de("Public TTC", Genre.MONTANT, "prix_public_ttc"))),
    TEDIS_HISTORIQUE_COMMANDES("Commandes", "Historique de vos commandes", Mode.COMMANDES,
            "en_ligne_historique_commandes", "commandes",
            Arrays.asList(Colonne.de("Date", Genre.JOUR_FRANCAIS, "date"),
                    Colonne.de("N° Commande", Genre.TEXTE, "numero"),
                    Colonne.libre("Type", Genre.TYPE_COMMANDE, "type"), Colonne.libre("Mode", Genre.CANAL, "canal"),
                    Colonne.libre("Etape", Genre.TEXTE, "etape"), Colonne.de("Total HT", Genre.MONTANT, "total_ht"),
                    Colonne.de("Remise", Genre.MONTANT, "total_remise"), Colonne.de("TVA", Genre.MONTANT, "total_tva"),
                    Colonne.de("Total TTC", Genre.MONTANT, "total_ttc"),
                    Colonne.de("Nbre Ligne", Genre.MONTANT, "nb_lignes"),
                    Colonne.de("Nbre Boite", Genre.MONTANT, "nb_boites"))),
    TEDIS_PROMOS_LABO("Commandes", "Promotions laboratoire", Mode.PROMOTIONS, "en_ligne_promotions", "1",
            Colonnes.promotions()),
    TEDIS_PROMOS_EXCLUSIVES("Commandes", "Promotions exclusives", Mode.PROMOTIONS, "en_ligne_promotions", "2",
            Colonnes.promotions());

    /** Facon de lire la liste. */
    public enum Mode {
        /** {total, lignes}, page par page, pour l'agence proposee par defaut au client. */
        CATALOGUE,
        /** {lignes} d'une rubrique de produits, pour la meme agence. */
        RUBRIQUE,
        /** {lignes} d'un type de promotion. */
        PROMOTIONS,
        /** Une reponse {bons} par quinzaine proposee. */
        BL_QUINZAINE,
        /** Un tableau par annee. */
        FACTURES_ANNEES,
        /** Tableau des commandes en attente, puis le detail de chacune. */
        COMMANDES_ATTENTE,
        /** {commandes} des derniers jours. */
        COMMANDES,
        /** Tableau des reclamations de l'annee ecoulee. */
        RECLAMATIONS
    }

    public enum Genre {
        TEXTE, MONTANT, DISPO, REFERENCE,
        /** AAAA-MM-JJ */
        JOUR,
        /** JJ/MM/AAAA */
        JOUR_FRANCAIS,
        /** « Oui » si une valeur est presente. */
        OUI,
        /** 2 : speciale, sinon normale. */
        TYPE_COMMANDE, CANAL
    }

    /** Colonne gardee : titre affiche et champ de la reponse (le premier non vide parmi {@code cles}). */
    public static final class Colonne {
        public final String[] cles;
        public final String titre;
        public final Genre genre;
        /** Champ absent de la reponse : lecture refusee. Sinon la cellule reste vide, comme sur le site. */
        public final boolean obligatoire;
        /** Valeur identique sur toutes les lignes ; null : lue dans la reponse. */
        public final String fixe;

        private Colonne(String titre, Genre genre, boolean obligatoire, String fixe, String... cles) {
            this.cles = cles;
            this.titre = titre;
            this.genre = genre;
            this.obligatoire = obligatoire;
            this.fixe = fixe;
        }

        static Colonne de(String titre, Genre genre, String... cles) {
            return new Colonne(titre, genre, true, null, cles);
        }

        static Colonne libre(String titre, Genre genre, String... cles) {
            return new Colonne(titre, genre, false, null, cles);
        }

        static Colonne fixe(String titre, String valeur) {
            return new Colonne(titre, Genre.TEXTE, false, valeur);
        }
    }

    private static final class Colonnes {
        static List<Colonne> catalogue(String statut) {
            return Arrays.asList(Colonne.libre("Référence", Genre.REFERENCE, "code"),
                    Colonne.de("Désignation", Genre.TEXTE, "designation"), Colonne.de("CIP", Genre.TEXTE, "cip1"),
                    Colonne.libre("EAN", Genre.TEXTE, "ean"),
                    statut == null ? Colonne.libre("Statut", Genre.TEXTE, "statut") : Colonne.fixe("Statut", statut),
                    Colonne.libre("Famille", Genre.TEXTE, "famille"), Colonne.libre("Nature", Genre.TEXTE, "nature"),
                    Colonne.libre("Laboratoire", Genre.TEXTE, "laboratoire"),
                    Colonne.de("Dispo", Genre.DISPO, "disponible"),
                    Colonne.de("Cession HT", Genre.MONTANT, "prix_cession_ht"),
                    Colonne.de("Public TTC", Genre.MONTANT, "prix_public_ttc"),
                    Colonne.libre("Colisage", Genre.MONTANT, "colisage"));
        }

        static List<Colonne> promotions() {
            return Arrays.asList(Colonne.de("Désignation", Genre.TEXTE, "designation"),
                    Colonne.de("CIP", Genre.TEXTE, "cip1"), Colonne.libre("EAN", Genre.TEXTE, "ean"),
                    Colonne.libre("Laboratoire", Genre.TEXTE, "laboratoire"),
                    Colonne.de("Date début", Genre.JOUR, "date_debut"), Colonne.de("Date fin", Genre.JOUR, "date_fin"),
                    Colonne.de("Cession HT", Genre.MONTANT, "prix_cession_ht"),
                    Colonne.de("Public TTC", Genre.MONTANT, "prix_public_ttc"));
        }
    }

    public final String rubrique;
    public final String libelle;
    public final Mode mode;
    /** Operation de lecture du serveur de TEDIS (parmi TransportExtranet.OPERATIONS). */
    public final String operation;
    /** Rubrique ou type demande, ou nom du tableau de la reponse. */
    public final String filtre;
    public final List<Colonne> colonnes;

    ListeTedis(String rubrique, String libelle, Mode mode, String operation, String filtre, List<Colonne> colonnes) {
        this.rubrique = rubrique;
        this.libelle = libelle;
        this.mode = mode;
        this.operation = operation;
        this.filtre = filtre;
        this.colonnes = Collections.unmodifiableList(colonnes);
    }

    /** Module du journal des collectes. */
    public String module() {
        return "LISTE_" + name();
    }

    /** Titre de la premiere colonne ajoutee (agence, quinzaine, annee, commande), null s'il n'y en a pas. */
    public String colonneContexte() {
        switch (mode) {
        case CATALOGUE:
        case RUBRIQUE:
            return "Agence";
        case BL_QUINZAINE:
            return "Quinzaine";
        case FACTURES_ANNEES:
            return "Année";
        case COMMANDES_ATTENTE:
            return "Commande du";
        default:
            return null;
        }
    }

    public JSONObject description() {
        JSONArray t = new JSONArray();
        if (colonneContexte() != null) {
            t.put(colonneContexte());
        }
        for (Colonne c : colonnes) {
            t.put(c.titre);
        }
        return new JSONObject().put("code", name()).put("source", "TEDIS").put("rubrique", rubrique)
                .put("libelle", libelle).put("colonnes", t);
    }

    public static ListeTedis parCode(String code) {
        for (ListeTedis l : values()) {
            if (l.name().equalsIgnoreCase(code == null ? "" : code.trim())) {
                return l;
            }
        }
        return null;
    }

    public static JSONArray catalogue() {
        JSONArray a = new JSONArray();
        for (ListeTedis l : values()) {
            a.put(l.description());
        }
        return a;
    }
}
