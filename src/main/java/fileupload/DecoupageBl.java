package fileupload;

import java.io.IOException;
import java.io.Reader;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.lang3.StringUtils;

/**
 * Demande du 01/12 (import de BL en masse, lot B) : decoupage d'un fichier DPCI ou UBIPHARM en une commande par numero
 * de BL, sans base. Memes colonnes et memes regles que l'import d'une commande ({@code FileFormaManager}) :
 * <ul>
 * <li>DPCI, sans en-tete : C code, B designation, D prix d'achat, E prix public, F TVA, G quantite ; une ligne a prix
 * d'achat et prix public nuls est une ligne d'unites gratuites ({@link CumulLigneImport#estLigneUgDpci}) ;</li>
 * <li>UBIPHARM (modele LABOREX), premiere ligne d'en-tete ignoree : D code, E designation, G UG, H quantite livree, I
 * prix de cession, J prix public, L TVA ;</li>
 * <li>COPHARMED (plan du 15/12, point 6), premiere ligne d'en-tete ignoree : B numero de BL, E code, F codes
 * alternatifs, G designation, J quantite livree, K UG, L prix de cession, M TVA (« 18% »), N prix public.</li>
 * </ul>
 * Le regroupement se fait sur le numero, pas sur l'ordre des lignes ; l'ordre des BL est celui de leur premiere ligne.
 * Une ligne sans numero, une colonne manquante, une quantite ou un prix non numerique ou negatif : le fichier est
 * refuse, avec le numero de la ligne (aucune commande n'est creee).
 */
public final class DecoupageBl {

    /** Au-dela, les erreurs suivantes ne sont plus detaillees (le fichier est refuse de toute facon). */
    static final int ERREURS_MAX = 50;

    private DecoupageBl() {
    }

    /** Une ligne du fichier. */
    public static final class Ligne {
        private final int numeroLigne;
        private final String code;
        private final String designation;
        private final int quantite;
        private final int ug;
        private final int prixAchat;
        private final int prixVente;
        private final String taux;
        private final List<String> colonnes;
        private final String lot;
        private final String peremption;

        Ligne(int numeroLigne, String code, String designation, int quantite, int ug, int prixAchat, int prixVente,
                String taux, List<String> colonnes) {
            this(numeroLigne, code, designation, quantite, ug, prixAchat, prixVente, taux, colonnes, null, null);
        }

        /** Modele regle par l'utilisateur ({@link ModeleFichier}) : lot et peremption (jj/mm/aaaa) de la ligne. */
        Ligne(int numeroLigne, String code, String designation, int quantite, int ug, int prixAchat, int prixVente,
                String taux, List<String> colonnes, String lot, String peremption) {
            this.numeroLigne = numeroLigne;
            this.code = code;
            this.designation = designation;
            this.quantite = quantite;
            this.ug = ug;
            this.prixAchat = prixAchat;
            this.prixVente = prixVente;
            this.taux = taux;
            this.colonnes = Collections.unmodifiableList(colonnes);
            this.lot = lot;
            this.peremption = peremption;
        }

        /** Numero de lot, ou null : les modeles fixes de l'import en masse n'en portent pas. */
        public String getLot() {
            return lot;
        }

        public String getPeremption() {
            return peremption;
        }

        /** Rang de la ligne dans le fichier, a partir de 1 (en-tete compris). */
        public int getNumeroLigne() {
            return numeroLigne;
        }

        public String getCode() {
            return code;
        }

        public String getDesignation() {
            return designation;
        }

        /** Quantite payee (0 pour une ligne d'unites gratuites DPCI). */
        public int getQuantite() {
            return quantite;
        }

        public int getUg() {
            return ug;
        }

        public int getPrixAchat() {
            return prixAchat;
        }

        public int getPrixVente() {
            return prixVente;
        }

        /** Taux de TVA tel que lu (DPCI : colonne F ; UBIPHARM : colonne L), null si la colonne manque. */
        public String getTaux() {
            return taux;
        }

        /** Valeurs brutes de la ligne (pour la liste des produits non reconnus). */
        public List<String> getColonnes() {
            return colonnes;
        }

        /** Montant HT de la ligne : quantite payee x prix d'achat (une ligne d'UG n'ajoute rien). */
        public long getMontantHt() {
            return (long) quantite * prixAchat;
        }
    }

    /** Les lignes d'un numero de BL. */
    public static final class Bl {
        private final String numero;
        private final List<Ligne> lignes = new ArrayList<>();

        Bl(String numero) {
            this.numero = numero;
        }

        void ajouter(Ligne l) {
            lignes.add(l);
        }

        public String getNumero() {
            return numero;
        }

        public List<Ligne> getLignes() {
            return Collections.unmodifiableList(lignes);
        }

        public int getNbLignes() {
            return lignes.size();
        }

        /** Unites livrees : quantites payees + unites gratuites. */
        public long getUnites() {
            long n = 0;
            for (Ligne l : lignes) {
                n += l.getQuantite() + l.getUg();
            }
            return n;
        }

        public long getMontantHt() {
            long m = 0;
            for (Ligne l : lignes) {
                m += l.getMontantHt();
            }
            return m;
        }

        /** Lot C : HT et TVA d'en-tete du BL, comme au pied de la facture ({@link MontantsBl}). */
        public MontantsBl getMontants() {
            MontantsBl m = new MontantsBl();
            for (Ligne l : lignes) {
                m.ajouter(l.getQuantite(), l.getPrixAchat(), l.getTaux());
            }
            return m;
        }
    }

    /** Refus d'une ligne. */
    public static final class Erreur {
        private final int numeroLigne;
        private final String message;

        Erreur(int numeroLigne, String message) {
            this.numeroLigne = numeroLigne;
            this.message = message;
        }

        public int getNumeroLigne() {
            return numeroLigne;
        }

        public String getMessage() {
            return message;
        }

        @Override
        public String toString() {
            return "ligne " + numeroLigne + " : " + message;
        }
    }

    /** Resultat du decoupage : les BL dans l'ordre du fichier, ou les erreurs (alors aucun BL). */
    public static final class Resultat {
        private final List<Bl> bls;
        private final List<Erreur> erreurs;
        private final int nbErreurs;
        private final int nbLignes;

        Resultat(List<Bl> bls, List<Erreur> erreurs, int nbErreurs, int nbLignes) {
            this.bls = Collections.unmodifiableList(bls);
            this.erreurs = Collections.unmodifiableList(erreurs);
            this.nbErreurs = nbErreurs;
            this.nbLignes = nbLignes;
        }

        public List<Bl> getBls() {
            return bls;
        }

        /** Les {@link DecoupageBl#ERREURS_MAX} premieres erreurs. */
        public List<Erreur> getErreurs() {
            return erreurs;
        }

        public int getNbErreurs() {
            return nbErreurs;
        }

        public boolean estValide() {
            return nbErreurs == 0;
        }

        /** Lignes de produits lues (en-tete et lignes vides exclues). */
        public int getNbLignes() {
            return nbLignes;
        }

        public Bl bl(String numero) {
            for (Bl b : bls) {
                if (b.getNumero().equals(numero)) {
                    return b;
                }
            }
            return null;
        }
    }

    /**
     * Lot C : une ligne lue avec les regles du decoupage (import d'une commande d'un seul BL) ; null si elle serait
     * refusee ou si le modele ne porte pas de numero.
     */
    public static Ligne ligne(String modele, int rang, List<String> c) {
        if (!NumeroBlImport.modeleAvecNumero(modele)) {
            return null;
        }
        List<Erreur> ignorees = new ArrayList<>();
        int[] n = { 0 };
        if (NumeroBlImport.COPHARMED.equals(modele)) {
            return ligneCopharmed(rang, c, ignorees, n);
        }
        return NumeroBlImport.DPCI.equals(modele) ? ligneDpci(rang, c, ignorees, n)
                : ligneUbipharm(rang, c, ignorees, n, FormatUbipharm.lire(null, null));
    }

    /** Fichier refuse en entier, pour cette raison. */
    public static Resultat refuse(String raison) {
        return new Resultat(Collections.emptyList(), List.of(new Erreur(0, raison)), 1, 0);
    }

    /** Decoupe le fichier ; modele DPCI ou LABOREX (UBIPHARM), sinon refus. */
    public static Resultat decouper(Reader fichier, String modele) throws IOException {
        return decouper(fichier, modele, null);
    }

    /** Plan du 23/12, point 3 : le nom du fichier porte l'etablissement quand ses lignes ne le donnent pas. */
    public static Resultat decouper(Reader fichier, String modele, String nomFichier) throws IOException {
        List<Erreur> erreurs = new ArrayList<>();
        int[] nbErreurs = { 0 };
        if (!NumeroBlImport.modeleAvecNumero(modele)) {
            erreurs.add(new Erreur(0, "Le modèle « " + modele
                    + " » ne porte pas de numéro de BL : seuls DPCI, UBIPHARM et COPHARMED s'importent en masse."));
            return new Resultat(Collections.emptyList(), erreurs, 1, 0);
        }
        boolean dpci = NumeroBlImport.DPCI.equals(modele);
        boolean copharmed = NumeroBlImport.COPHARMED.equals(modele);
        Map<String, Bl> parNumero = new LinkedHashMap<>();
        int rang = 0;
        int nbLignes = 0;
        FormatUbipharm disposition = FormatUbipharm.lire(null, null);
        try (CSVParser parser = new CSVParser(fichier, CSVFormat.EXCEL.withDelimiter(';'))) {
            for (CSVRecord r : parser) {
                rang++;
                List<String> c = new ArrayList<>(r.size());
                r.forEach(c::add);
                if (!dpci && rang == 1) {
                    if (!copharmed) {
                        disposition = FormatUbipharm.lire(c, nomFichier);
                    }
                    continue; // en-tete UBIPHARM ou COPHARMED
                }
                c = disposition.colonnes(c);
                if (ligneVide(c)) {
                    continue;
                }
                nbLignes++;
                Ligne ligne = dpci ? ligneDpci(rang, c, erreurs, nbErreurs)
                        : copharmed ? ligneCopharmed(rang, c, erreurs, nbErreurs)
                                : ligneUbipharm(rang, c, erreurs, nbErreurs, disposition);
                if (ligne == null) {
                    continue;
                }
                String numero = NumeroBlImport.lire(modele, c);
                if (numero == null) {
                    erreur(erreurs, nbErreurs, rang, dpci
                            ? "numéro de BL absent (colonne I) ou de plus de 20 caractères"
                            : copharmed ? "numéro de BL absent (colonne B) ou de plus de 20 caractères"
                                    : disposition.isSansEtablissement()
                                            ? "numéro de BL incomplet : ce fichier ne donne pas l'établissement, gardez-lui le nom d'origine du grossiste (exemple : FACTURE-BKE-787599.csv)"
                                            : "numéro de BL absent (colonnes A et B) ou de plus de 20 caractères");
                    continue;
                }
                parNumero.computeIfAbsent(numero, Bl::new).lignes.add(ligne);
            }
        }
        if (nbLignes == 0 && nbErreurs[0] == 0) {
            erreur(erreurs, nbErreurs, 0, "le fichier ne contient aucune ligne de produit");
        }
        if (nbErreurs[0] > 0) {
            return new Resultat(Collections.emptyList(), erreurs, nbErreurs[0], nbLignes);
        }
        return new Resultat(new ArrayList<>(parNumero.values()), erreurs, 0, nbLignes);
    }

    private static Ligne ligneDpci(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs) {
        if (c.size() < 9) {
            erreur(erreurs, nbErreurs, rang, "colonne manquante (" + c.size() + " colonnes, 9 attendues)");
            return null;
        }
        Double pa = decimal(c.get(3));
        Double pv = decimal(c.get(4));
        Integer qte = entier(c.get(6));
        String code = c.get(2); // tel quel, comme l'import d'une commande
        String refus = refus(StringUtils.trimToNull(code), qte, pa, pv, "G", "D", "E");
        if (refus != null) {
            erreur(erreurs, nbErreurs, rang, refus);
            return null;
        }
        boolean ug = CumulLigneImport.estLigneUgDpci(pa, pv);
        return new Ligne(rang, code, c.get(1), ug ? 0 : qte, ug ? qte : 0, pa.intValue(), pv.intValue(), c.get(5), c);
    }

    private static Ligne ligneUbipharm(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs,
            FormatUbipharm disposition) {
        if (c.size() < 10) {
            erreur(erreurs, nbErreurs, rang, "colonne manquante (" + c.size() + " colonnes, " + disposition.attendues()
                    + " au moins attendues)");
            return null;
        }
        Integer qte = entier(c.get(7));
        Integer ug = entier(c.get(6));
        Double pa = decimal(c.get(8));
        Double pv = decimal(c.get(9));
        String code = c.get(3);
        String refus = refus(StringUtils.trimToNull(code), qte, pa, pv, disposition.lettre('H'),
                disposition.lettre('I'), disposition.lettre('J'));
        if (refus == null && (ug == null || ug < 0)) {
            refus = "unités gratuites non numériques ou négatives (colonne " + disposition.lettre('G') + " : « "
                    + c.get(6) + " »)";
        }
        if (refus != null) {
            erreur(erreurs, nbErreurs, rang, refus);
            return null;
        }
        return new Ligne(rang, code, c.get(4), qte, ug, pa.intValue(), pv.intValue(), c.size() > 11 ? c.get(11) : null,
                c);
    }

    /** Plan du 15/12, point 6 : ligne Copharmed (15 colonnes ; la colonne O, prix TTC, n'est pas lue). */
    private static Ligne ligneCopharmed(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs) {
        if (c.size() < 14) {
            erreur(erreurs, nbErreurs, rang, "colonne manquante (" + c.size() + " colonnes, 14 au moins attendues)");
            return null;
        }
        Integer qte = entier(c.get(9));
        Integer ug = entier(c.get(10));
        Double pa = decimal(c.get(11));
        Double pv = decimal(c.get(13));
        String code = c.get(4);
        String refus = refus(StringUtils.trimToNull(code), qte, pa, pv, "J", "L", "N");
        if (refus == null && (ug == null || ug < 0)) {
            refus = "unités gratuites non numériques ou négatives (colonne K : « " + c.get(10) + " »)";
        }
        if (refus != null) {
            erreur(erreurs, nbErreurs, rang, refus);
            return null;
        }
        return new Ligne(rang, code, c.get(6), qte, ug, pa.intValue(), pv.intValue(), TvaImport.sansPourcent(c.get(12)),
                c);
    }

    private static String refus(String code, Integer qte, Double pa, Double pv, String colQte, String colPa,
            String colPv) {
        if (code == null) {
            return "code produit absent";
        }
        if (qte == null || qte < 0) {
            return "quantité non numérique ou négative (colonne " + colQte + ")";
        }
        if (pa == null || pa < 0) {
            return "prix d'achat non numérique ou négatif (colonne " + colPa + ")";
        }
        if (pv == null || pv < 0) {
            return "prix public non numérique ou négatif (colonne " + colPv + ")";
        }
        return null;
    }

    private static void erreur(List<Erreur> erreurs, int[] nb, int rang, String message) {
        nb[0]++;
        if (erreurs.size() < ERREURS_MAX) {
            erreurs.add(new Erreur(rang, message));
        }
    }

    private static boolean ligneVide(List<String> c) {
        for (String s : c) {
            if (StringUtils.isNotBlank(s)) {
                return false;
            }
        }
        return true;
    }

    /** Meme lecture que l'import d'une commande : Integer.parseInt (espaces de bord toleres). */
    private static Integer entier(String s) {
        try {
            return Integer.parseInt(StringUtils.trim(s));
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Double decimal(String s) {
        try {
            double d = Double.parseDouble(StringUtils.trim(s));
            return Double.isFinite(d) ? d : null;
        } catch (RuntimeException e) {
            return null;
        }
    }
}
