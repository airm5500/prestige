package rest.service.impl.dci;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * Plan du 29/11, point 8 : mise a jour des DCI des produits a partir d'un fichier (onglet « Mise a jour des produits »
 * de Gestion DCI). Calcul pur, sans base : memes regles que le script recup_dci_produits.sql que la pharmacie lancait a
 * la main.
 * <ul>
 * <li>un produit est reconnu 1. par PICODE (CIP, EAN 13, CIP2, CIP3, CIP4 du produit), sinon 2. par PSACIP (memes
 * colonnes), sinon 3. par le libelle (nom du produit, sans tenir compte des majuscules, des accents ni des espaces de
 * bord). La regle la plus sure l'emporte ; si, a ce niveau, le fichier donne deux DCI differentes, le produit est «
 * ambigu » et n'est pas modifie ;</li>
 * <li>la DCI est cherchee par son code ; a defaut par son nom (sans espaces, majuscules ni accents : la DCI active ou
 * reactivee par ce fichier, puis la plus ancienne) ; a defaut, elle est creee (code et nom du fichier). Un code inconnu
 * sans nom dans le fichier n'est pas cree : ses produits ne sont pas modifies ;</li>
 * <li>un produit mis a jour garde la DCI du fichier et elle seule (une seule DCI par produit) ; un produit qui a deja
 * exactement cette DCI, active, n'est pas touche.</li>
 * </ul>
 * Une DCI creee porte le code du fichier et son nom sans accent (version du 06/10 du script). Ecarts voulus avec le
 * script : un code vide dans le fichier ne reconnait aucun produit (le script aurait pris les produits sans EAN) ; une
 * DCI supprimee reprise par son code ou son nom est reactivee (sinon le produit serait lie a une DCI invisible) ; les
 * espaces de bord d'un code du produit sont ignores (un EAN saisi avec une espace devant est reconnu, le script le
 * manquait).
 */
public final class MiseAJourDci {

    /** Longueur de t_dci.str_NAME. */
    public static final int NOM_MAX = 40;
    public static final int CODE_MAX = 40;

    public static final String ORIGINE_CODE = "code";
    public static final String ORIGINE_NOM = "nom";
    public static final String ORIGINE_A_CREER = "a creer";
    public static final String ORIGINE_SANS_NOM = "sans nom";

    private MiseAJourDci() {
    }

    /** Ligne du fichier. */
    public static final class Ligne {
        final int numero;
        final String picode, psacip, libelle, codeDci, nomDci;

        public Ligne(int numero, String picode, String psacip, String libelle, String codeDci, String nomDci) {
            this.numero = numero;
            this.picode = code(picode);
            this.psacip = code(psacip);
            this.libelle = libelle(libelle);
            this.codeDci = code(codeDci);
            this.nomDci = nomDci == null ? "" : nomDci.trim();
        }
    }

    /** Produit de la base (t_famille). */
    public static final class Produit {
        final String id, nom;
        final String[] codes;

        public Produit(String id, String nom, String... codes) {
            this.id = id;
            this.nom = nom == null ? "" : nom;
            this.codes = codes;
        }
    }

    /** DCI de la base (t_dci). */
    public static final class Dci {
        final String id, code, nom, statut, creation;

        public Dci(String id, String code, String nom, String statut, String creation) {
            this.id = id;
            this.code = code == null ? "" : code;
            this.nom = nom == null ? "" : nom;
            this.statut = statut;
            this.creation = creation == null ? "" : creation;
        }

        boolean active() {
            return "enable".equals(statut);
        }
    }

    /** Lien produit -> DCI (t_famille_dci). */
    public static final class Lien {
        final String id, produit, dci, statut;

        public Lien(String id, String produit, String dci, String statut) {
            this.id = id;
            this.produit = produit;
            this.dci = dci;
            this.statut = statut;
        }

        boolean actif() {
            return statut == null || statut.isEmpty() || "enable".equals(statut);
        }
    }

    /** DCI du fichier rapprochee de la base. */
    public static final class DciRetenue {
        public final String code, nom, origine;
        /** null : a creer (ou sans nom). */
        public final String id;
        /** DCI existante supprimee, a reactiver. */
        public final boolean aReactiver;
        public final int premiereLigne;
        /** Vidage : identifiant de la DCI recreee (l'ancien si son code existait) ; null : celui tire du code. */
        public final String idRecree;

        DciRetenue(String code, String nom, String origine, String id, boolean aReactiver, int premiereLigne) {
            this(code, nom, origine, id, aReactiver, premiereLigne, null);
        }

        DciRetenue(String code, String nom, String origine, String id, boolean aReactiver, int premiereLigne,
                String idRecree) {
            this.code = code;
            this.nom = nom;
            this.origine = origine;
            this.id = id;
            this.aReactiver = aReactiver;
            this.premiereLigne = premiereLigne;
            this.idRecree = idRecree;
        }

        /** Nom d'une DCI creee : celui du fichier, sans accent (comme les noms deja en base), coupe a 40. */
        public String nomCree() {
            String n = sansAccent(nom);
            return n.length() > NOM_MAX ? n.substring(0, NOM_MAX) : n;
        }

        /** Identifiant final (celui de la DCI creee pour une DCI « a creer »). */
        public String idFinal() {
            if (id != null) {
                return id;
            }
            return ORIGINE_A_CREER.equals(origine) ? (idRecree != null ? idRecree : idDciCreee(code)) : null;
        }
    }

    /** Produit reconnu. */
    public static final class Reconnu {
        public final String produit, nom;
        public final int regle;
        public final Set<String> codesDci;
        /** DCI retenue (null si ambigu). */
        public final DciRetenue dci;
        /** Liens actuels du produit. */
        public final List<Lien> liens;

        Reconnu(String produit, String nom, int regle, Set<String> codesDci, DciRetenue dci, List<Lien> liens) {
            this.produit = produit;
            this.nom = nom;
            this.regle = regle;
            this.codesDci = codesDci;
            this.dci = dci;
            this.liens = liens;
        }

        /** Lien garde par la mise a jour : un lien vers la DCI retenue, l'actif d'abord (null : a creer). */
        public Lien lienGarde() {
            Lien garde = null;
            String cible = dci == null ? null : dci.idFinal();
            for (Lien x : liens) {
                if (x.dci.equals(cible) && (garde == null || (x.actif() && !garde.actif()))) {
                    garde = x;
                }
            }
            return garde;
        }

        public boolean ambigu() {
            return codesDci.size() > 1;
        }

        /** Produit modifie par la mise a jour. */
        public boolean aModifier() {
            if (ambigu() || dci == null || ORIGINE_SANS_NOM.equals(dci.origine)) {
                return false;
            }
            return !dejaAJour();
        }

        /** Deja exactement la DCI du fichier, active, et elle seule. */
        public boolean dejaAJour() {
            return dci != null && dci.id != null && !dci.aReactiver && liens.size() == 1
                    && liens.get(0).dci.equals(dci.id) && liens.get(0).actif();
        }
    }

    /** Resultat du calcul. */
    public static final class Plan {
        public final int lignes;
        /** Par code DCI du fichier, dans l'ordre des codes. */
        public final Map<String, DciRetenue> dci;
        /** Produits reconnus, par nom puis identifiant. */
        public final List<Reconnu> produits;
        /** Calcul fait pour un vidage (base sans DCI ni liens). */
        public final boolean vidage;

        Plan(int lignes, Map<String, DciRetenue> dci, List<Reconnu> produits) {
            this(lignes, dci, produits, false);
        }

        Plan(int lignes, Map<String, DciRetenue> dci, List<Reconnu> produits, boolean vidage) {
            this.lignes = lignes;
            this.dci = dci;
            this.produits = produits;
            this.vidage = vidage;
        }

        public List<Reconnu> aModifier() {
            List<Reconnu> l = new ArrayList<>();
            for (Reconnu r : produits) {
                if (r.aModifier()) {
                    l.add(r);
                }
            }
            return l;
        }

        /** DCI a creer reellement (utilisees par au moins un produit modifie). */
        public List<DciRetenue> aCreer() {
            Map<String, DciRetenue> m = new TreeMap<>();
            for (Reconnu r : aModifier()) {
                if (r.dci.id == null) {
                    m.put(r.dci.code, r.dci);
                }
            }
            return new ArrayList<>(m.values());
        }

        /** DCI supprimees a reactiver reellement. */
        public List<DciRetenue> aReactiver() {
            Map<String, DciRetenue> m = new TreeMap<>();
            for (Reconnu r : aModifier()) {
                if (r.dci.aReactiver) {
                    m.put(r.dci.code, r.dci);
                }
            }
            return new ArrayList<>(m.values());
        }

        /**
         * Empreinte des changements : l'application refuse si la base a change depuis l'apercu (memes produits, memes
         * liens avant, meme DCI apres).
         */
        public String empreinte() {
            StringBuilder sb = new StringBuilder();
            for (Reconnu r : aModifier()) {
                sb.append(r.produit).append('>').append(r.dci.code).append('=').append(r.dci.idFinal()).append(':');
                List<String> l = new ArrayList<>();
                for (Lien x : r.liens) {
                    l.add(x.id + '/' + x.dci + '/' + x.statut);
                }
                Collections.sort(l);
                sb.append(String.join(",", l)).append('\n');
            }
            return md5(sb.toString());
        }
    }

    /* ------------------------------------------------------------ normalisation */

    static String sansAccent(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }

    /** Code (CIP, EAN, code DCI) : sans espaces de bord, en majuscules. */
    static String code(String s) {
        return s == null ? "" : s.trim().toUpperCase(Locale.ROOT);
    }

    /** Libelle de produit : comparaison sans majuscules, accents ni espaces de bord. */
    static String libelle(String s) {
        return s == null ? "" : sansAccent(s.trim()).toUpperCase(Locale.ROOT);
    }

    /** Nom de DCI : comparaison sans espaces (aucun), majuscules ni accents. */
    static String nomDci(String s) {
        return s == null ? "" : sansAccent(s.replace(" ", "")).toUpperCase(Locale.ROOT);
    }

    /**
     * Lignes de l'apercu « Propositions Mayité » (onglet Gestion DCI) : une ligne par article propose, reconnu par son
     * CIP. propositions : {CIP, libelle, nom de la DCI proposee}. Le calcul ignore une ligne sans code DCI : chaque DCI
     * proposee recoit un code stable tire de son nom (« MAYITE- » + 16 caracteres du MD5) ; une DCI de la base de meme
     * nom est reprise par son nom, sinon la DCI est creee avec ce code.
     */
    public static List<Ligne> lignesPropositions(List<String[]> propositions) {
        List<Ligne> r = new ArrayList<>();
        for (String[] p : propositions) {
            String nom = p[2] == null ? "" : p[2].trim();
            String code = nom.isEmpty() ? "" : "MAYITE-" + md5(nomDci(nom)).substring(0, 16).toUpperCase(Locale.ROOT);
            r.add(new Ligne(r.size() + 1, "", p[0], p[1], code, nom));
        }
        return r;
    }

    static String md5(String s) {
        try {
            byte[] h = MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8));
            return String.format("%032x", new BigInteger(1, h));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Identifiant d'une DCI creee : comme le script (98 + 18 chiffres tires du MD5 du code). */
    public static String idDciCreee(String code) {
        return "98" + chiffres(code);
    }

    /** Identifiant d'un lien cree : comme le script (99 + 18 chiffres tires du MD5 de « produit|dci »). */
    public static String idLienCree(String produit, String dci) {
        return "99" + chiffres(produit + "|" + dci);
    }

    private static String chiffres(String s) {
        String d = new BigInteger(md5(s).substring(0, 14), 16).toString();
        StringBuilder sb = new StringBuilder();
        for (int i = d.length(); i < 18; i++) {
            sb.append('0');
        }
        return sb.append(d).toString();
    }

    /* ------------------------------------------------------------ calcul */

    public static Plan calculer(List<Ligne> fichier, List<Produit> produits, List<Dci> dcis, List<Lien> liens) {
        // DCI de la base, par code et par nom
        Map<String, Dci> parCode = new HashMap<>();
        Map<String, List<Dci>> parNom = new HashMap<>();
        for (Dci d : dcis) {
            if (!d.code.isEmpty()) {
                parCode.put(code(d.code), d);
            }
            parNom.computeIfAbsent(nomDci(d.nom), k -> new ArrayList<>()).add(d);
        }
        // DCI du fichier
        Map<String, String> nomsFichier = new TreeMap<>();
        Map<String, Integer> premiere = new HashMap<>();
        for (Ligne l : fichier) {
            if (l.codeDci.isEmpty()) {
                continue;
            }
            premiere.putIfAbsent(l.codeDci, l.numero);
            String n = nomsFichier.get(l.codeDci);
            if (n == null || l.nomDci.compareTo(n) > 0) {
                nomsFichier.put(l.codeDci, l.nomDci); // MAX(dci_libelle) du script
            }
        }
        // Par nom : la DCI active d'abord. Une DCI supprimee que le fichier reprend par son code sera reactivee : elle
        // compte des maintenant comme active, sinon un second passage du meme fichier changerait de DCI.
        Set<String> reprisesParCode = new HashSet<>();
        for (String c : nomsFichier.keySet()) {
            if (parCode.containsKey(c)) {
                reprisesParCode.add(parCode.get(c).id);
            }
        }
        Comparator<Dci> preference = Comparator
                .comparing((Dci d) -> d.active() || reprisesParCode.contains(d.id) ? 0 : 1)
                .thenComparing(d -> d.creation).thenComparing(d -> d.id);
        Map<String, DciRetenue> retenues = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : nomsFichier.entrySet()) {
            String c = e.getKey(), nom = e.getValue();
            int p = premiere.get(c);
            Dci d = parCode.get(c);
            if (d != null) {
                retenues.put(c, new DciRetenue(c, nom, ORIGINE_CODE, d.id, !d.active(), p));
                continue;
            }
            List<Dci> memeNom = nom.isEmpty() ? null : parNom.get(nomDci(nom));
            if (memeNom != null && !memeNom.isEmpty()) {
                Dci m = Collections.min(memeNom, preference);
                retenues.put(c, new DciRetenue(c, nom, ORIGINE_NOM, m.id, !m.active(), p));
            } else {
                retenues.put(c,
                        new DciRetenue(c, nom, nom.isEmpty() ? ORIGINE_SANS_NOM : ORIGINE_A_CREER, null, false, p));
            }
        }
        // Lignes du fichier par code produit et par libelle
        Map<String, Set<String>> parPicode = new HashMap<>(), parPsacip = new HashMap<>(), parLibelle = new HashMap<>();
        for (Ligne l : fichier) {
            if (l.codeDci.isEmpty()) {
                continue;
            }
            if (!l.picode.isEmpty()) {
                parPicode.computeIfAbsent(l.picode, k -> new TreeSet<>()).add(l.codeDci);
            }
            if (!l.psacip.isEmpty()) {
                parPsacip.computeIfAbsent(l.psacip, k -> new TreeSet<>()).add(l.codeDci);
            }
            if (!l.libelle.isEmpty()) {
                parLibelle.computeIfAbsent(l.libelle, k -> new TreeSet<>()).add(l.codeDci);
            }
        }
        Map<String, List<Lien>> liensParProduit = new HashMap<>();
        for (Lien x : liens) {
            liensParProduit.computeIfAbsent(x.produit, k -> new ArrayList<>()).add(x);
        }
        List<Reconnu> reconnus = new ArrayList<>();
        for (Produit p : produits) {
            int regle = 0;
            Set<String> codes = new TreeSet<>();
            for (int r = 1; r <= 3 && codes.isEmpty(); r++) {
                if (r == 3) {
                    Set<String> s = parLibelle.get(libelle(p.nom));
                    if (s != null) {
                        codes.addAll(s);
                    }
                } else {
                    Map<String, Set<String>> index = r == 1 ? parPicode : parPsacip;
                    for (String c : p.codes) {
                        String k = code(c);
                        Set<String> s = k.isEmpty() ? null : index.get(k);
                        if (s != null) {
                            codes.addAll(s);
                        }
                    }
                }
                regle = r;
            }
            if (codes.isEmpty()) {
                continue;
            }
            DciRetenue d = codes.size() == 1 ? retenues.get(codes.iterator().next()) : null;
            List<Lien> ls = liensParProduit.getOrDefault(p.id, Collections.emptyList());
            reconnus.add(new Reconnu(p.id, p.nom, regle, codes, d, ls));
        }
        reconnus.sort(Comparator.comparing((Reconnu r) -> r.nom).thenComparing(r -> r.produit));
        return new Plan(fichier.size(), retenues, reconnus);
    }

    /* ------------------------------------------------------------ vidage */

    /**
     * Vidage (case « Vider les DCI existantes avant la mise a jour ») : toutes les DCI et tous les liens sont retires,
     * puis seules les DCI des produits reconnus sont recreees, avec le code et le nom (sans accent) du fichier. Les
     * produits sont reconnus comme sans vidage. Une DCI dont le code existait garde son identifiant (et son nom si le
     * fichier n'en donne pas) ; un code inconnu sans nom n'est pas cree. Un produit ambigu ou non reconnu n'a plus de
     * DCI.
     */
    public static Plan calculerApresVidage(List<Ligne> fichier, List<Produit> produits, List<Dci> dcis) {
        Plan p = calculer(fichier, produits, Collections.emptyList(), Collections.emptyList());
        Map<String, Dci> parCode = new HashMap<>();
        Set<String> idsBase = new HashSet<>();
        for (Dci d : dcis) {
            idsBase.add(d.id);
            if (!d.code.isEmpty()) {
                parCode.put(code(d.code), d);
            }
        }
        Set<String> pris = new HashSet<>();
        for (String c : p.dci.keySet()) {
            if (parCode.containsKey(c)) {
                pris.add(parCode.get(c).id);
            }
        }
        Map<String, DciRetenue> retenues = new LinkedHashMap<>();
        for (DciRetenue d : p.dci.values()) {
            Dci b = parCode.get(d.code);
            String nom = d.nom.isEmpty() && b != null ? b.nom : d.nom;
            String id = b != null ? b.id : idDciCreee(d.code);
            // un identifiant tire du code qui serait deja celui d'une autre DCI de la base : on en tire un autre
            for (int k = 2; b == null && (pris.contains(id) || idsBase.contains(id)); k++) {
                id = idDciCreee(d.code + "|" + k);
            }
            pris.add(id);
            retenues.put(d.code, new DciRetenue(d.code, nom, nom.isEmpty() ? ORIGINE_SANS_NOM : ORIGINE_A_CREER, null,
                    false, d.premiereLigne, id));
        }
        List<Reconnu> reconnus = new ArrayList<>();
        for (Reconnu r : p.produits) {
            reconnus.add(new Reconnu(r.produit, r.nom, r.regle, r.codesDci,
                    r.dci == null ? null : retenues.get(r.dci.code), Collections.emptyList()));
        }
        return new Plan(p.lignes, retenues, reconnus, true);
    }

    /** DCI apres un vidage : celles des produits mis a jour, actives. */
    public static List<Dci> dciApresVidage(Plan p) {
        List<Dci> l = new ArrayList<>();
        for (DciRetenue d : p.aCreer()) {
            l.add(new Dci(d.idFinal(), left(d.code, CODE_MAX), d.nomCree(), "enable", ""));
        }
        return l;
    }

    /**
     * Liens apres un vidage : un par produit mis a jour. Le lien d'avant vers la meme DCI garde son identifiant
     * (l'actif d'abord), sinon l'identifiant est tire du produit et de la DCI.
     */
    public static List<Lien> liensApresVidage(Plan p, List<Lien> avant) {
        Map<String, Lien> parCouple = new HashMap<>();
        for (Lien x : avant) {
            Lien g = parCouple.get(x.produit + "|" + x.dci);
            if (g == null || (x.actif() && !g.actif())) {
                parCouple.put(x.produit + "|" + x.dci, x);
            }
        }
        List<Lien> l = new ArrayList<>();
        for (Reconnu r : p.aModifier()) {
            String dci = r.dci.idFinal();
            Lien g = parCouple.get(r.produit + "|" + dci);
            l.add(new Lien(g != null ? g.id : idLienCree(r.produit, dci), r.produit, dci, "enable"));
        }
        return l;
    }

    /** Empreinte de toutes les DCI et de tous les liens (identifiant, code, nom, produit, statut). */
    public static String etat(List<Dci> dcis, List<Lien> liens) {
        List<String> l = new ArrayList<>();
        for (Dci d : dcis) {
            l.add("D/" + d.id + "/" + d.code + "/" + d.nom + "/" + d.statut);
        }
        for (Lien x : liens) {
            l.add("L/" + x.id + "/" + x.produit + "/" + x.dci + "/" + x.statut);
        }
        Collections.sort(l);
        return md5(String.join("\n", l));
    }

    /** Empreinte d'un vidage : le plan et toute la base (une DCI ou un lien change ailleurs suffit a refuser). */
    public static String empreinteVidage(Plan p, List<Dci> dcis, List<Lien> liens) {
        return md5("vidage\n" + p.empreinte() + "\n" + etat(dcis, liens));
    }

    static String left(String s, int n) {
        return s.length() > n ? s.substring(0, n) : s;
    }

    /* ------------------------------------------------------------ colonnes du fichier */

    /** Titres reconnus pour chaque colonne (sans majuscules, accents, espaces ni ponctuation). */
    static final String[][] TITRES = { { "PICODE", "CIP", "CODECIP", "CODE", "EAN", "EAN13", "CODEPRODUIT" },
            { "PSACIP", "ANCIENCIP", "ANCIENCODE", "CIP7" },
            { "PSLIBPSLIBC", "LIBELLE", "LIBELLEPRODUIT", "DESIGNATION", "PRODUIT", "NOMPRODUIT" },
            { "PBDCIC", "CODEDCI", "DCICODE" }, { "DCLIB", "DCI", "LIBELLEDCI", "NOMDCI", "DCILIBELLE" } };

    static String titre(String s) {
        return libelle(s).replaceAll("[^A-Z0-9]", "");
    }

    /**
     * Position des colonnes PICODE, PSACIP, libelle, code DCI, nom DCI (-1 : absente).
     *
     * @throws IllegalArgumentException
     *             si le code DCI manque, ou si ni PICODE ni libelle n'est trouve
     */
    public static int[] colonnes(List<String> titres) {
        int[] pos = { -1, -1, -1, -1, -1 };
        for (int k = 0; k < TITRES.length; k++) {
            for (String t : TITRES[k]) {
                for (int i = 0; i < titres.size() && pos[k] < 0; i++) {
                    if (titre(titres.get(i)).equals(t) && !dejaPris(pos, i)) {
                        pos[k] = i;
                    }
                }
            }
        }
        if (pos[3] < 0 || (pos[0] < 0 && pos[2] < 0)) {
            throw new IllegalArgumentException("Colonnes attendues : PICODE (ou CIP), PSACIP (facultatif), "
                    + "PSLIBPSLIBC (ou Libellé), PBDCIC (ou Code DCI) et DCLIB (ou DCI). Colonnes lues : "
                    + String.join(", ", titres) + ".");
        }
        return pos;
    }

    private static boolean dejaPris(int[] pos, int i) {
        for (int p : pos) {
            if (p == i) {
                return true;
            }
        }
        return false;
    }

    /** Lignes du fichier, d'apres les colonnes reconnues ; numero = rang dans le fichier (a partir de 1). */
    public static List<Ligne> lignes(List<List<String>> donnees, int[] pos) {
        List<Ligne> l = new ArrayList<>();
        int n = 0;
        for (List<String> d : donnees) {
            n++;
            l.add(new Ligne(n, cellule(d, pos[0]), cellule(d, pos[1]), cellule(d, pos[2]), cellule(d, pos[3]),
                    cellule(d, pos[4])));
        }
        return l;
    }

    private static String cellule(List<String> d, int i) {
        return i < 0 || i >= d.size() || d.get(i) == null ? "" : d.get(i);
    }
}
