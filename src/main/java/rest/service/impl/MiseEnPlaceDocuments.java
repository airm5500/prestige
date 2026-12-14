package rest.service.impl;

import dal.TUser;
import etiquetagepro.LecteurTableau;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ProduitService;

/**
 * Demande du 12/12 (ferke) : mise en place de la reserve a partir des anciennes fiches « R… » / « RV … ».
 * <ul>
 * <li>import d'un fichier (CSV ou Excel, par exemple l'export des produits d'un emplacement) : chaque ligne est
 * reconnue par son identifiant ou par son CIP ; seules les fiches de reserve avec du stock sont reprises, les autres
 * lignes sont rendues avec leur raison ;</li>
 * <li>pour chaque fiche R, le produit principal est cherche (CIP sans le R, CIP sans le dernier chiffre, code
 * grossiste, meme nom) ; une correspondance douteuse (noms differents, plusieurs candidats, principal desactive, stock
 * du fichier different du stock en base) est « a confirmer » ;</li>
 * <li>la validation (ReserveServiceImpl.miseEnPlace) ajoute le stock de la fiche R a la reserve du principal ;</li>
 * <li>apres validation : rapport Excel, puis desactivation des fiches R reprises (stock a 0).</li>
 * </ul>
 * La MAJ est une maj_rapide_reserve de type MISE_EN_PLACE : liste, terminer, abandonner et annuler passent par les MAJ
 * rapides.
 */
@Stateless
public class MiseEnPlaceDocuments {

    private static final Logger LOG = Logger.getLogger(MiseEnPlaceDocuments.class.getName());
    private static final String TYPE = MajRapideDocuments.TYPE_MISE_EN_PLACE;
    private static final int ETAT_MAX = 255;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private ProduitService produitService;

    private static String empl(TUser user) {
        return user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    private static JSONObject refus(String message) {
        return new JSONObject().put("success", false).put("msg", message).put("message", message);
    }

    /** Entier lu en base ; une colonne tinyint(1) (bool_CONFIRME, bool_RESERVE) arrive en Boolean. */
    private static int entier(Object o) {
        if (o instanceof Boolean) {
            return Boolean.TRUE.equals(o) ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static String texte(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String date(Object o) {
        return o == null ? "" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format((Date) o);
    }

    private static String tronquer(String s) {
        return s == null ? null : s.length() <= ETAT_MAX ? s : s.substring(0, ETAT_MAX);
    }

    private int motifId() {
        @SuppressWarnings("unchecked")
        List<Object> m = em.createNativeQuery("SELECT id FROM motif_maj_rapide_reserve WHERE libelle = ?1 LIMIT 1")
                .setParameter(1, ReserveServiceImpl.MOTIF_MISE_EN_PLACE).getResultList();
        return m.isEmpty() ? 4 : entier(m.get(0));
    }

    /** En-tete [statut, auteur, type] d'une MAJ du magasin, ou null. */
    private Object[] entete(TUser user, int majId, boolean verrou) {
        @SuppressWarnings("unchecked")
        List<Object[]> r = em
                .createNativeQuery("SELECT statut, lg_USER_ID, str_TYPE FROM maj_rapide_reserve WHERE id = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2" + (verrou ? " FOR UPDATE" : ""))
                .setParameter(1, majId).setParameter(2, empl(user)).getResultList();
        return r.isEmpty() ? null : r.get(0);
    }

    /** Refus si la mise en place n'est pas modifiable par cet utilisateur. */
    private String refusModification(TUser user, Object[] e) {
        if (e == null || !TYPE.equals(texte(e[2]))) {
            return "Mise en place introuvable.";
        }
        if (!MajRapideDocuments.EN_COURS.equals(texte(e[0]))) {
            return "Cette mise en place est "
                    + (MajRapideDocuments.VALIDEE.equals(texte(e[0])) ? "terminée" : "annulée")
                    + " : elle ne se modifie plus.";
        }
        if (!user.getLgUSERID().equals(texte(e[1]))) {
            return "Cette mise en place appartient à un autre opérateur : vous pouvez la consulter, pas la modifier.";
        }
        return null;
    }

    // ------------------------------------------------------------------ index des produits

    /** Produit lu pour la correspondance. */
    static final class Produit {

        final String id;
        final String cip;
        final String nom;
        final boolean actif;

        Produit(String id, String cip, String nom, String statut) {
            this.id = id;
            this.cip = MiseEnPlaceReserve.cip(cip);
            this.nom = nom == null ? "" : nom.trim();
            this.actif = "enable".equals(statut);
        }

        boolean ficheReserve() {
            return MiseEnPlaceReserve.estFicheReserve(cip, nom);
        }
    }

    /** Index en memoire : fiches par identifiant, principaux par CIP, par code grossiste et par nom normalise. */
    static final class Index {

        final Map<String, Produit> parId = new HashMap<>();
        final Map<String, List<Produit>> fichesParCip = new HashMap<>();
        final Map<String, List<Produit>> principauxParCip = new HashMap<>();
        final Map<String, List<Produit>> principauxParCode = new HashMap<>();
        final Map<String, List<Produit>> principauxParNom = new HashMap<>();
        /* demande du 13/12 : CIP numerique sans son dernier chiffre (CIP voisin), et premier mot du nom (nom proche) */
        final Map<String, List<Produit>> principauxParRacine = new HashMap<>();
        final Map<String, List<Produit>> principauxParPremierMot = new HashMap<>();
        /* contre-verification Codex : index a part, les regles existantes ne voient pas les CIP sans zero de tete */
        final Map<String, List<Produit>> principauxParCipSansZero = new HashMap<>();

        void ajouter(Produit p) {
            parId.put(p.id, p);
            if (p.ficheReserve()) {
                fichesParCip.computeIfAbsent(p.cip, k -> new ArrayList<>()).add(p);
            } else {
                principauxParCip.computeIfAbsent(p.cip, k -> new ArrayList<>()).add(p);
                String n = MiseEnPlaceReserve.nom(p.nom);
                if (!n.isEmpty()) {
                    principauxParNom.computeIfAbsent(n, k -> new ArrayList<>()).add(p);
                    principauxParPremierMot.computeIfAbsent(n.split(" ")[0], k -> new ArrayList<>()).add(p);
                }
                String z = MiseEnPlaceReserve.sansZeros(p.cip);
                principauxParCipSansZero.computeIfAbsent(z, k -> new ArrayList<>()).add(p);
                if (racine(z) != null) {
                    principauxParRacine.computeIfAbsent(racine(z), k -> new ArrayList<>()).add(p);
                }
            }
        }

        /** CIP numerique d'au moins 7 chiffres sans son dernier chiffre ; null sinon (pas de CIP voisin). */
        static String racine(String cip) {
            return cip != null && cip.length() >= 7 && cip.matches("\\d+") ? cip.substring(0, cip.length() - 1) : null;
        }

        void code(String familleId, String code) {
            Produit p = parId.get(familleId);
            String c = MiseEnPlaceReserve.cip(code);
            if (p != null && !p.ficheReserve() && !c.isEmpty()) {
                List<Produit> l = principauxParCode.computeIfAbsent(c, k -> new ArrayList<>());
                if (!l.contains(p)) {
                    l.add(p);
                }
            }
        }
    }

    private Index index() {
        Index ix = new Index();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT lg_FAMILLE_ID, int_CIP, str_NAME, str_STATUT FROM t_famille" + " WHERE str_STATUT <> 'delete'")
                .getResultList();
        for (Object[] r : rows) {
            ix.ajouter(new Produit(texte(r[0]), texte(r[1]), texte(r[2]), texte(r[3])));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> codes = em
                .createNativeQuery("SELECT lg_FAMILLE_ID, str_CODE_ARTICLE FROM t_famille_grossiste"
                        + " WHERE str_CODE_ARTICLE IS NOT NULL AND str_CODE_ARTICLE <> '' AND str_STATUT <> 'delete'")
                .getResultList();
        for (Object[] r : codes) {
            ix.code(texte(r[0]), texte(r[1]));
        }
        return ix;
    }

    /** Correspondance trouvee pour une fiche R : principal (ou null), comment, nombre de candidats. */
    static final class Trouve {

        final Produit principal;
        final String correspondance;
        final int candidats;
        /* demande du 13/12 : CIP voisin ou nom proche, la ligne est toujours a confirmer */
        final boolean approchant;

        Trouve(Produit principal, String correspondance, int candidats) {
            this(principal, correspondance, candidats, false);
        }

        Trouve(Produit principal, String correspondance, int candidats, boolean approchant) {
            this.principal = principal;
            this.correspondance = correspondance;
            this.candidats = candidats;
            this.approchant = approchant;
        }
    }

    /** Candidats actifs d'abord ; a egalite, ordre des noms (resultat stable). */
    private static List<Produit> preferes(List<Produit> c) {
        List<Produit> actifs = new ArrayList<>();
        for (Produit p : c) {
            if (p.actif) {
                actifs.add(p);
            }
        }
        List<Produit> out = new ArrayList<>(actifs.isEmpty() ? c : actifs);
        out.sort((a, b) -> a.nom.compareTo(b.nom) != 0 ? a.nom.compareTo(b.nom) : a.id.compareTo(b.id));
        return out;
    }

    static Trouve trouver(Index ix, Produit fiche) {
        List<String[]> essais = MiseEnPlaceReserve.cipsCandidats(fiche.cip);
        for (String[] e : essais) {
            List<Produit> c = ix.principauxParCip.get(e[0]);
            if (c != null && !c.isEmpty()) {
                List<Produit> p = preferes(c);
                return new Trouve(p.get(0), e[1], p.size());
            }
        }
        Set<Produit> parCode = new java.util.LinkedHashSet<>();
        for (String[] e : essais) {
            List<Produit> c = ix.principauxParCode.get(e[0]);
            if (c != null) {
                parCode.addAll(c);
            }
        }
        if (!parCode.isEmpty()) {
            List<Produit> p = preferes(new ArrayList<>(parCode));
            return new Trouve(p.get(0), "Code grossiste", p.size());
        }
        List<Produit> c = ix.principauxParNom.get(MiseEnPlaceReserve.nom(fiche.nom));
        if (c != null && !c.isEmpty()) {
            List<Produit> p = preferes(c);
            return new Trouve(p.get(0), "Même nom", p.size());
        }
        return elargir(ix, fiche);
    }

    /**
     * Demande du 13/12 (ferke, 42 fiches RV sur 379 sans principal) : apres les regles precedentes, inchangees,
     * <ol>
     * <li>meme CIP que la fiche, ou CIP sans zero de tete (correspondances exactes) ;</li>
     * <li>CIP voisin : CIP numerique dont seul le dernier chiffre differe, noms compatibles ;</li>
     * <li>nom proche : meme premier mot, memes nombres, ressemblance d'au moins 70 %.</li>
     * </ol>
     * Toutes sont « approchantes » : la ligne est a confirmer (contre-verification Codex : un meme CIP ne garantit pas
     * la meme forme, CPR / GEL).
     */
    static Trouve elargir(Index ix, Produit fiche) {
        String base = fiche.cip.replaceFirst("^RV?", "");
        List<Produit> meme = ix.principauxParCip.get(fiche.cip);
        if (meme != null && !meme.isEmpty()) {
            List<Produit> p = preferes(meme);
            return new Trouve(p.get(0), "Même CIP que la fiche", p.size(), true);
        }
        List<Produit> zero = ix.principauxParCipSansZero.get(MiseEnPlaceReserve.sansZeros(base));
        if (zero != null && !zero.isEmpty()) {
            List<Produit> p = preferes(zero);
            return new Trouve(p.get(0), "CIP sans le zéro de tête", p.size(), true);
        }
        String z = MiseEnPlaceReserve.sansZeros(base);
        Produit voisin = meilleur(fiche, Index.racine(z) == null ? null : ix.principauxParRacine.get(Index.racine(z)),
                0d);
        if (voisin != null) {
            return new Trouve(voisin, "CIP voisin (dernier chiffre différent)", 1, true);
        }
        String n = MiseEnPlaceReserve.nom(fiche.nom);
        Produit proche = n.isEmpty() ? null : meilleur(fiche, ix.principauxParPremierMot.get(n.split(" ")[0]), 0.7d);
        if (proche != null) {
            return new Trouve(proche, "Nom proche", 1, true);
        }
        return new Trouve(null, "Aucun produit principal trouvé", 0);
    }

    /**
     * Candidat aux noms compatibles le plus ressemblant (au moins le seuil), actif d'abord ; null s'il n'y en a pas.
     */
    private static Produit meilleur(Produit fiche, List<Produit> candidats, double seuil) {
        if (candidats == null) {
            return null;
        }
        Produit best = null;
        double score = -1d;
        for (Produit c : preferes(candidats)) {
            if (c.id.equals(fiche.id) || !MiseEnPlaceReserve.nomsCompatibles(fiche.nom, c.nom)) {
                continue;
            }
            double s = MiseEnPlaceReserve.ressemblance(fiche.nom, c.nom);
            if (s >= seuil && s > score) {
                best = c;
                score = s;
            }
        }
        if (best != null && !best.actif) {
            for (Produit c : candidats) {
                if (c.actif && MiseEnPlaceReserve.nomsCompatibles(fiche.nom, c.nom)
                        && MiseEnPlaceReserve.ressemblance(fiche.nom, c.nom) >= seuil) {
                    return c;
                }
            }
        }
        return best;
    }

    /** [rayon, reserve] du produit dans le magasin (0 si absent). */
    /** Stock actuel (rayon, reserve) d'un produit au magasin (reprise des echecs). */
    public int[] stockActuel(String familleId, String empl) {
        return stock(familleId, empl);
    }

    private int[] stock(String familleId, String empl) {
        @SuppressWarnings("unchecked")
        List<Object[]> r = em
                .createNativeQuery("SELECT (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs"
                        + " WHERE fs.lg_FAMILLE_ID = ?1 AND fs.lg_EMPLACEMENT_ID = ?2 AND fs.str_STATUT = 'enable'"
                        + " ORDER BY fs.lg_FAMILLE_STOCK_ID LIMIT 1),"
                        + " (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = ?1"
                        + " AND t.lg_EMPLACEMENT_ID = ?2 AND t.lg_TYPE_STOCK_ID = '2' LIMIT 1)")
                .setParameter(1, familleId).setParameter(2, empl).getResultList();
        Object[] o = r.get(0);
        return new int[] { entier(o[0]), entier(o[1]) };
    }

    /**
     * Stock de la fiche pour sa desactivation : rayon et reserve du magasin de l'operateur, puis rayon et reserve des
     * autres magasins (somme des valeurs absolues : un negatif compte aussi). Lignes verrouillees (FOR UPDATE).
     */
    private int[] stockTousMagasins(String familleId, String empl) {
        @SuppressWarnings("unchecked")
        List<Object[]> rayons = em
                .createNativeQuery("SELECT lg_EMPLACEMENT_ID, COALESCE(int_NUMBER_AVAILABLE, 0)"
                        + " FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1 ORDER BY lg_FAMILLE_STOCK_ID FOR UPDATE")
                .setParameter(1, familleId).getResultList();
        @SuppressWarnings("unchecked")
        List<Object[]> reserves = em.createNativeQuery("SELECT lg_EMPLACEMENT_ID, COALESCE(int_NUMBER, 0)"
                + " FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1 AND lg_TYPE_STOCK_ID = '2'"
                + " ORDER BY lg_TYPE_STOCK_FAMILLE_ID FOR UPDATE").setParameter(1, familleId).getResultList();
        int[] st = new int[3];
        for (Object[] r : rayons) {
            st[empl.equals(texte(r[0])) ? 0 : 2] += Math.abs(entier(r[1]));
        }
        for (Object[] r : reserves) {
            st[empl.equals(texte(r[0])) ? 1 : 2] += Math.abs(entier(r[1]));
        }
        return st;
    }

    /**
     * Lignes de stock et codes grossiste de la fiche actifs juste avant sa desactivation (« S:id,...;G:id,... ») :
     * l'annulation ne reactive que ceux-la.
     */
    private String actifsAvantDesactivation(String familleId) {
        @SuppressWarnings("unchecked")
        List<Object> stocks = em
                .createNativeQuery("SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock"
                        + " WHERE lg_FAMILLE_ID = ?1 AND str_STATUT = 'enable' ORDER BY lg_FAMILLE_STOCK_ID")
                .setParameter(1, familleId).getResultList();
        @SuppressWarnings("unchecked")
        List<Object> codes = em
                .createNativeQuery("SELECT lg_FAMILLE_GROSSISTE_ID FROM t_famille_grossiste"
                        + " WHERE lg_FAMILLE_ID = ?1 AND str_STATUT = 'enable' ORDER BY lg_FAMILLE_GROSSISTE_ID")
                .setParameter(1, familleId).getResultList();
        return "S:" + stocks.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(",")) + ";G:"
                + codes.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(","));
    }

    // ------------------------------------------------------------------ import

    /**
     * Importe un fichier : cree une mise en place EN_COURS au nom de l'operateur et une ligne par fiche R reprise.
     * Renvoie l'identifiant, le nombre de lignes creees et les lignes du fichier ignorees avec leur raison.
     */
    public JSONObject importer(TUser user, String nomFichier, byte[] contenu) {
        List<List<String>> tableau;
        try {
            etiquetagepro.Tableau lu = LecteurTableau.lire(nomFichier, contenu, null, false);
            /* contre-verification du 13/12 : au-dela de la limite du lecteur, la fin serait perdue sans le dire */
            if (lu.getLignesIgnorees() > 0) {
                int max = LecteurTableau.MAX_LIGNES;
                return refus("Fichier trop long : plus de " + (max / 1000) + " " + String.format("%03d", max % 1000)
                        + " lignes (" + lu.getLignesIgnorees() + " de trop). Découpez-le en plusieurs fichiers.");
            }
            tableau = lu.getLignes();
        } catch (IOException e) {
            return refus(e.getMessage());
        }
        MiseEnPlaceReserve.Lecture lecture = MiseEnPlaceReserve.lire(tableau);
        if (lecture.refus != null) {
            return refus(lecture.refus);
        }
        if (lecture.lignes.isEmpty()) {
            return refus("Aucune ligne de produit dans ce fichier.");
        }
        String empl = empl(user);
        Index ix = index();
        /* fiches R deja dans une mise en place en cours (de n'importe quel operateur) */
        Map<String, Integer> ailleurs = new HashMap<>();
        @SuppressWarnings("unchecked")
        List<Object[]> enCours = em
                .createNativeQuery("SELECT l.lg_FAMILLE_SOURCE_ID, m.id FROM maj_rapide_reserve_ligne l"
                        + " JOIN maj_rapide_reserve m ON m.id = l.maj_id WHERE m.lg_EMPLACEMENT_ID = ?1 AND m.statut = 'EN_COURS'"
                        + " AND m.str_TYPE = ?2 AND l.statut = 'A_VALIDER' AND l.lg_FAMILLE_SOURCE_ID IS NOT NULL")
                .setParameter(1, empl).setParameter(2, TYPE).getResultList();
        for (Object[] r : enCours) {
            ailleurs.put(texte(r[0]), entier(r[1]));
        }
        Date maintenant = new Date();
        em.createNativeQuery("INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, str_TYPE,"
                + " int_MOTIF_DEFAUT_ID, dt_CREATED, dt_UPDATED) VALUES (?1, ?2, 'EN_COURS', ?3, ?4, ?5, ?5)")
                .setParameter(1, empl).setParameter(2, user.getLgUSERID()).setParameter(3, TYPE)
                .setParameter(4, motifId()).setParameter(5, maintenant).executeUpdate();
        int majId = entier(em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult());
        int motif = motifId();
        JSONArray ignorees = new JSONArray();
        Set<String> sources = new HashSet<>();
        Set<String> principaux = new HashSet<>();
        int creees = 0;
        int aConfirmer = 0;
        int sansPrincipal = 0;
        for (MiseEnPlaceReserve.LigneFichier lf : lecture.lignes) {
            String ref = !lf.id.isEmpty() ? lf.id : lf.cip;
            Produit fiche = lf.id.isEmpty() ? null : ix.parId.get(lf.id);
            if (fiche == null && !lf.cip.isEmpty()) {
                List<Produit> c = ix.fichesParCip.get(lf.cip);
                if (c != null && !c.isEmpty()) {
                    fiche = preferes(c).get(0);
                } else if (ix.principauxParCip.containsKey(lf.cip)) {
                    fiche = ix.principauxParCip.get(lf.cip).get(0);
                }
            }
            if (fiche == null) {
                ignorees.put(ignoree(lf, ref, "Produit introuvable (ni l'identifiant ni le CIP)."));
                continue;
            }
            if (!fiche.ficheReserve()) {
                ignorees.put(ignoree(lf, ref,
                        "Pas une fiche de réserve (CIP en R… ou nom en RV …) : " + fiche.cip + " " + fiche.nom + "."));
                continue;
            }
            if (!sources.add(fiche.id)) {
                ignorees.put(ignoree(lf, ref, "Fiche " + fiche.cip + " en double dans le fichier."));
                continue;
            }
            if (ailleurs.containsKey(fiche.id)) {
                ignorees.put(ignoree(lf, ref, "Fiche " + fiche.cip + " déjà dans la mise en place n° "
                        + ailleurs.get(fiche.id) + " en cours."));
                continue;
            }
            int[] st = stock(fiche.id, empl);
            if (st[0] == 0 && st[1] == 0) {
                ignorees.put(
                        ignoree(lf, ref, "Fiche " + fiche.cip + " " + fiche.nom + " : stock à 0, rien à reprendre."));
                continue;
            }
            Trouve t = trouver(ix, fiche);
            List<String> etat = new ArrayList<>();
            String fiabilite;
            Produit p = t.principal;
            if (p != null && !principaux.add(p.id)) {
                etat.add("Même produit principal (" + p.cip + ") qu'une autre fiche de ce fichier : choisissez-en un"
                        + " autre ou validez l'autre ligne d'abord, puis importez celle-ci à part.");
                p = null;
            }
            if (p == null) {
                fiabilite = MiseEnPlaceReserve.SANS_PRINCIPAL;
                if (etat.isEmpty()) {
                    etat.add("Aucun produit principal trouvé : choisissez-le.");
                }
            } else {
                fiabilite = MiseEnPlaceReserve.fiabilite(fiche.nom, p.nom);
                if (t.approchant) {
                    fiabilite = MiseEnPlaceReserve.A_CONFIRMER;
                    etat.add("Correspondance approchée (" + t.correspondance + ") : vérifiez le principal.");
                }
                if (t.candidats > 1) {
                    fiabilite = MiseEnPlaceReserve.A_CONFIRMER;
                    etat.add(t.candidats + " produits correspondent : vérifiez le principal.");
                }
                if (!p.actif) {
                    fiabilite = MiseEnPlaceReserve.A_CONFIRMER;
                    etat.add("Le produit principal est désactivé.");
                }
            }
            if (lf.stock != null && lf.stock != st[0]) {
                if (p != null) {
                    fiabilite = MiseEnPlaceReserve.A_CONFIRMER;
                }
                etat.add("Stock du fichier " + lf.stock + ", stock en base " + st[0] + " : c'est le stock en base qui"
                        + " sera repris.");
            }
            int[] sp = p == null ? new int[] { 0, 0 } : stock(p.id, empl);
            em.createNativeQuery("INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID,"
                    + " int_SOURCE_VU, int_SOURCE_FICHIER, int_RAYON_VU, int_RESERVE_VU, int_MOTIF_ID,"
                    + " str_CORRESPONDANCE, str_FIABILITE, bool_CONFIRME, str_ETAT, statut, dt_CREATED, dt_UPDATED)"
                    + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0, ?11, 'A_VALIDER', ?12, ?12)")
                    .setParameter(1, majId).setParameter(2, p == null ? fiche.id : p.id).setParameter(3, fiche.id)
                    .setParameter(4, st[0]).setParameter(5, lf.stock).setParameter(6, sp[0]).setParameter(7, sp[1])
                    .setParameter(8, motif).setParameter(9, tronquer(t.correspondance)).setParameter(10, fiabilite)
                    .setParameter(11, etat.isEmpty() ? null : tronquer(String.join(" ", etat)))
                    .setParameter(12, maintenant).executeUpdate();
            creees++;
            if (MiseEnPlaceReserve.A_CONFIRMER.equals(fiabilite)) {
                aConfirmer++;
            } else if (MiseEnPlaceReserve.SANS_PRINCIPAL.equals(fiabilite)) {
                sansPrincipal++;
            }
        }
        if (creees == 0) {
            em.createNativeQuery("DELETE FROM maj_rapide_reserve WHERE id = ?1").setParameter(1, majId).executeUpdate();
            return refus("Aucune fiche de réserve à reprendre dans ce fichier (" + ignorees.length()
                    + " ligne(s) ignorée(s)).").put("ignorees", ignorees);
        }
        LOG.log(Level.INFO, "miseEnPlace import n={0} lignes={1} ignorees={2} user={3}",
                new Object[] { majId, creees, ignorees.length(), user.getLgUSERID() });
        return new JSONObject().put("success", true).put("id", majId).put("lignes", creees)
                .put("aConfirmer", aConfirmer).put("sansPrincipal", sansPrincipal).put("ignorees", ignorees);
    }

    private static JSONObject ignoree(MiseEnPlaceReserve.LigneFichier lf, String ref, String raison) {
        return new JSONObject().put("ligne", lf.numero).put("reference", ref).put("raison", raison);
    }

    // ------------------------------------------------------------------ detail

    /**
     * Pour une mise en place en cours, les lignes a valider reprennent le stock actuel (fiche R et principal) ; une
     * ligne dont le stock a change le dit, et sa confirmation est a refaire.
     */
    private void rafraichir(int majId, String empl) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT id, lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID, int_SOURCE_VU,"
                + " int_RAYON_VU, int_RESERVE_VU FROM maj_rapide_reserve_ligne WHERE maj_id = ?1 AND statut = 'A_VALIDER'"
                + " AND lg_FAMILLE_SOURCE_ID IS NOT NULL").setParameter(1, majId).getResultList();
        for (Object[] r : rows) {
            boolean sansPrincipal = texte(r[1]).equals(texte(r[2]));
            int[] s = stock(texte(r[2]), empl);
            int[] p = sansPrincipal ? new int[] { 0, 0 } : stock(texte(r[1]), empl);
            if (s[0] != entier(r[3]) || p[0] != entier(r[4]) || p[1] != entier(r[5])) {
                String etat = "Le stock a changé depuis l'affichage (fiche R " + entier(r[3]) + " → " + s[0]
                        + (sansPrincipal ? ""
                                : ", rayon " + entier(r[4]) + " → " + p[0] + ", réserve " + entier(r[5]) + " → " + p[1])
                        + ") : vérifiez.";
                em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET int_SOURCE_VU = ?1, int_RAYON_VU = ?2,"
                        + " int_RESERVE_VU = ?3, bool_CONFIRME = 0, str_ETAT = ?4, dt_UPDATED = NOW() WHERE id = ?5"
                        + " AND statut = 'A_VALIDER'").setParameter(1, s[0]).setParameter(2, p[0]).setParameter(3, p[1])
                        .setParameter(4, tronquer(etat)).setParameter(5, ((Number) r[0]).longValue()).executeUpdate();
            }
        }
    }

    private static final String OPERATEUR = "TRIM(CONCAT(COALESCE(%1$s.str_FIRST_NAME,''),' ',COALESCE(%1$s.str_LAST_NAME,'')))";

    /** Requete des lignes (detail et rapport). */
    private List<Object[]> lignes(int majId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT l.id, l.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.str_STATUT,"
                + " l.lg_FAMILLE_SOURCE_ID, s.int_CIP AS sourceCip, s.str_NAME AS sourceNom, s.str_STATUT AS sourceStatut, l.int_SOURCE_VU, l.int_SOURCE_FICHIER,"
                + " l.int_RAYON_VU, l.int_RESERVE_VU, l.int_RAYON, l.int_RESERVE, l.str_CORRESPONDANCE, l.str_FIABILITE,"
                + " l.bool_CONFIRME, l.statut, l.str_ETAT, l.dt_VALIDATION, " + String.format(OPERATEUR, "v")
                + ", mv.int_QTE, l.dt_SOURCE_DESACTIVEE, l.lg_AJUSTEMENT_DETAIL_ID, l.lg_MOUVEMENT_ID, f.int_PRICE AS prixPrincipal, s.int_PRICE AS prixSource"
                + " FROM maj_rapide_reserve_ligne l" + " JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID"
                + " JOIN t_famille s ON s.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID"
                + " LEFT JOIN t_user v ON v.lg_USER_ID = l.lg_USER_VALIDATION"
                + " LEFT JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID"
                + " WHERE l.maj_id = ?1 ORDER BY s.str_NAME, l.id").setParameter(1, majId).getResultList();
        return rows;
    }

    private static JSONObject ligne(Object[] r) {
        boolean sansPrincipal = texte(r[1]).equals(texte(r[5]));
        JSONObject l = new JSONObject().put("ligneId", ((Number) r[0]).longValue()).put("sourceId", texte(r[5]))
                .put("sourceCip", MiseEnPlaceReserve.cip(texte(r[6]))).put("sourceDesignation", texte(r[7]))
                .put("sourceActive", "enable".equals(texte(r[8]))).put("sourceVu", entier(r[9]))
                .put("sourceFichier", r[10] == null ? JSONObject.NULL : entier(r[10]))
                .put("correspondance", texte(r[15])).put("fiabilite", texte(r[16])).put("confirme", entier(r[17]) == 1)
                .put("statut", texte(r[18])).put("etat", texte(r[19])).put("dtValidation", date(r[20]))
                .put("validePar", texte(r[21])).put("qte", r[22] == null ? JSONObject.NULL : entier(r[22]))
                .put("dtDesactivation", date(r[23])).put("sansPrincipal", sansPrincipal)
                /* demande du 13/12 : prix de vente des deux produits, pour les comparer */
                .put("sourcePrix", r[27] == null ? JSONObject.NULL : entier(r[27]));
        if (sansPrincipal) {
            l.put("principalId", "").put("principalCip", "").put("principalDesignation", "").put("principalActif", true)
                    .put("principalPrix", JSONObject.NULL);
        } else {
            l.put("principalId", texte(r[1])).put("principalCip", MiseEnPlaceReserve.cip(texte(r[2])))
                    .put("principalDesignation", texte(r[3])).put("principalActif", "enable".equals(texte(r[4])))
                    .put("principalPrix", r[26] == null ? JSONObject.NULL : entier(r[26]));
        }
        l.put("rayonVu", entier(r[11])).put("reserveVu", entier(r[12]));
        boolean validee = MajRapideDocuments.VALIDEE.equals(texte(r[18]));
        /* reserve apres : celle enregistree a la validation, sinon celle prevue (reserve + stock de la fiche R) */
        l.put("reserveApres", validee ? entier(r[14]) : sansPrincipal ? 0 : entier(r[12]) + Math.max(0, entier(r[9])));
        l.put("totalAvant", entier(r[11]) + entier(r[12]));
        l.put("totalApres", (validee ? entier(r[13]) + entier(r[14])
                : entier(r[11]) + entier(r[12]) + (sansPrincipal ? 0 : Math.max(0, entier(r[9])))));
        boolean aConfirmer = MiseEnPlaceReserve.A_CONFIRMER.equals(texte(r[16])) && entier(r[17]) != 1;
        l.put("pret", "A_VALIDER".equals(texte(r[18])) && !sansPrincipal && !aConfirmer && entier(r[9]) > 0);
        return l;
    }

    public JSONObject detail(TUser user, int majId) {
        @SuppressWarnings("unchecked")
        List<Object[]> en = em
                .createNativeQuery("SELECT m.id, m.dt_CREATED, m.statut, m.lg_USER_ID, " + String.format(OPERATEUR, "u")
                        + ", m.str_TYPE, m.dt_ANNULATION, m.str_MOTIF_ANNULATION"
                        + " FROM maj_rapide_reserve m LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID"
                        + " WHERE m.id = ?1 AND m.lg_EMPLACEMENT_ID = ?2")
                .setParameter(1, majId).setParameter(2, empl(user)).getResultList();
        if (en.isEmpty() || !TYPE.equals(texte(en.get(0)[5]))) {
            return refus("Mise en place introuvable.");
        }
        Object[] e = en.get(0);
        boolean modifiable = MajRapideDocuments.EN_COURS.equals(texte(e[2])) && user.getLgUSERID().equals(texte(e[3]));
        if (modifiable) {
            rafraichir(majId, empl(user));
        }
        JSONArray out = new JSONArray();
        int validees = 0;
        int aValider = 0;
        int quantite = 0;
        int aDesactiver = 0;
        int echecs = 0;
        for (Object[] r : lignes(majId)) {
            JSONObject l = ligne(r);
            out.put(l);
            if (MajRapideDocuments.VALIDEE.equals(l.getString("statut"))) {
                validees++;
                quantite += l.optInt("qte", 0);
                if (l.getString("dtDesactivation").isEmpty() && l.getBoolean("sourceActive")) {
                    aDesactiver++;
                }
            } else if ("A_VALIDER".equals(l.getString("statut"))) {
                aValider++;
            } else if (MajRapideDocuments.ECHEC.equals(l.getString("statut"))) {
                echecs++;
            }
        }
        return new JSONObject().put("success", true).put("id", entier(e[0])).put("dtCreation", date(e[1]))
                .put("statut", texte(e[2])).put("userId", texte(e[3])).put("operateur", texte(e[4]))
                .put("dtAnnulation", date(e[6])).put("motifAnnulation", texte(e[7])).put("modifiable", modifiable)
                .put("auteur", user.getLgUSERID().equals(texte(e[3]))).put("validees", validees)
                .put("aValider", aValider).put("quantite", quantite).put("aDesactiver", aDesactiver)
                .put("echecs", echecs).put("lignes", out);
    }

    // ------------------------------------------------------------------ modification d'une ligne

    /**
     * Change le produit principal d'une ligne (fiabilite MANUELLE) et/ou la confirme. in : {principalId?, confirme?}.
     */
    public JSONObject modifierLigne(TUser user, int majId, long ligneId, JSONObject in) {
        String r = refusModification(user, entete(user, majId, true));
        if (r != null) {
            return refus(r);
        }
        @SuppressWarnings("unchecked")
        List<Object[]> li = em
                .createNativeQuery("SELECT lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID, statut, str_FIABILITE"
                        + " FROM maj_rapide_reserve_ligne WHERE id = ?1 AND maj_id = ?2 FOR UPDATE")
                .setParameter(1, ligneId).setParameter(2, majId).getResultList();
        if (li.isEmpty() || li.get(0)[1] == null) {
            return refus("Ligne introuvable.");
        }
        if (!"A_VALIDER".equals(texte(li.get(0)[2]))) {
            return refus("Cette ligne est déjà validée : elle ne se modifie plus.");
        }
        String sourceId = texte(li.get(0)[1]);
        String empl = empl(user);
        String principalId = in.optString("principalId", "").trim();
        if (!principalId.isEmpty() && !principalId.equals(texte(li.get(0)[0]))) {
            @SuppressWarnings("unchecked")
            List<Object[]> p = em.createNativeQuery(
                    "SELECT lg_FAMILLE_ID, int_CIP, str_NAME, str_STATUT FROM t_famille" + " WHERE lg_FAMILLE_ID = ?1")
                    .setParameter(1, principalId).getResultList();
            if (p.isEmpty() || "delete".equals(texte(p.get(0)[3]))) {
                return refus("Produit principal introuvable.");
            }
            if (principalId.equals(sourceId)
                    || MiseEnPlaceReserve.estFicheReserve(texte(p.get(0)[1]), texte(p.get(0)[2]))) {
                return refus("Le produit principal ne peut pas être une fiche de réserve (R… ou RV …).");
            }
            int deja = entier(em
                    .createNativeQuery("SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ?1"
                            + " AND lg_FAMILLE_ID = ?2 AND id <> ?3")
                    .setParameter(1, majId).setParameter(2, principalId).setParameter(3, ligneId).getSingleResult());
            if (deja > 0) {
                return refus("Ce produit est déjà le principal d'une autre ligne de cette mise en place.");
            }
            int[] sp = stock(principalId, empl);
            int[] ss = stock(sourceId, empl);
            String etat = "enable".equals(texte(p.get(0)[3])) ? null : "Le produit principal est désactivé.";
            em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET lg_FAMILLE_ID = ?1, int_RAYON_VU = ?2,"
                    + " int_RESERVE_VU = ?3, int_SOURCE_VU = ?4, str_CORRESPONDANCE = 'Choisi par l''opérateur',"
                    + " str_FIABILITE = ?5, bool_CONFIRME = ?6, str_ETAT = ?7, dt_UPDATED = NOW() WHERE id = ?8")
                    .setParameter(1, principalId).setParameter(2, sp[0]).setParameter(3, sp[1]).setParameter(4, ss[0])
                    .setParameter(5, etat == null ? MiseEnPlaceReserve.MANUELLE : MiseEnPlaceReserve.A_CONFIRMER)
                    .setParameter(6, in.optBoolean("confirme", false) ? 1 : 0).setParameter(7, etat)
                    .setParameter(8, ligneId).executeUpdate();
        } else if (in.has("confirme")) {
            if (texte(li.get(0)[0]).equals(sourceId)) {
                return refus("Choisissez d'abord le produit principal.");
            }
            em.createNativeQuery(
                    "UPDATE maj_rapide_reserve_ligne SET bool_CONFIRME = ?1, dt_UPDATED = NOW()" + " WHERE id = ?2")
                    .setParameter(1, in.optBoolean("confirme", false) ? 1 : 0).setParameter(2, ligneId).executeUpdate();
        }
        return new JSONObject().put("success", true);
    }

    /** Retire une ligne non validee. */
    public JSONObject retirerLigne(TUser user, int majId, long ligneId) {
        String r = refusModification(user, entete(user, majId, true));
        if (r != null) {
            return refus(r);
        }
        int n = em.createNativeQuery(
                "DELETE FROM maj_rapide_reserve_ligne WHERE id = ?1 AND maj_id = ?2" + " AND statut = 'A_VALIDER'")
                .setParameter(1, ligneId).setParameter(2, majId).executeUpdate();
        return n == 1 ? new JSONObject().put("success", true) : refus("Cette ligne est déjà validée ou retirée.");
    }

    /** Controle avant validation. */
    public String refusValidation(TUser user, int majId) {
        return refusModification(user, entete(user, majId, false));
    }

    /** Lignes a valider (toutes, ou celles demandees), dans l'ordre des identifiants. */
    public List<Long> lignesAValider(int majId, List<Long> demandees) {
        @SuppressWarnings("unchecked")
        List<Object> rows = em
                .createNativeQuery("SELECT id FROM maj_rapide_reserve_ligne WHERE maj_id = ?1"
                        + " AND statut = 'A_VALIDER' AND lg_FAMILLE_SOURCE_ID IS NOT NULL ORDER BY id")
                .setParameter(1, majId).getResultList();
        List<Long> out = new ArrayList<>();
        for (Object o : rows) {
            long id = ((Number) o).longValue();
            if (demandees == null || demandees.isEmpty() || demandees.contains(id)) {
                out.add(id);
            }
        }
        return out;
    }

    /** Refus de validation notes sur leurs lignes. */
    public void apresValidation(int majId, JSONArray details) {
        for (int i = 0; details != null && i < details.length(); i++) {
            JSONObject d = details.getJSONObject(i);
            if (!d.optBoolean("success", false) && d.has("ligneId")) {
                em.createNativeQuery(
                        "UPDATE maj_rapide_reserve_ligne SET str_ETAT = ?1, dt_ECHEC = NOW(), dt_UPDATED = NOW()"
                                + " WHERE id = ?2 AND maj_id = ?3 AND statut = 'A_VALIDER'")
                        .setParameter(1, tronquer(d.optString("message", d.optString("msg", "Refusé"))))
                        .setParameter(2, d.getLong("ligneId")).setParameter(3, majId).executeUpdate();
            }
        }
    }

    // ------------------------------------------------------------------ desactivation des fiches R

    /**
     * Desactive les fiches R des lignes validees (chemin habituel de desactivation d'un produit : fiche, stocks, codes
     * grossiste, journal), seulement si leur stock est a 0 et qu'aucune autre mise en place en cours ne les attend.
     */
    public JSONObject desactiver(TUser user, int majId) {
        Object[] e = entete(user, majId, true);
        if (e == null || !TYPE.equals(texte(e[2]))) {
            return refus("Mise en place introuvable.");
        }
        if (!user.getLgUSERID().equals(texte(e[1]))) {
            return refus("Seul l'auteur de la mise en place désactive ses fiches R.");
        }
        if (MajRapideDocuments.ANNULEE.equals(texte(e[0]))) {
            return refus("Cette mise en place est annulée.");
        }
        String empl = empl(user);
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT l.id, l.lg_FAMILLE_SOURCE_ID, s.int_CIP, s.str_STATUT"
                + " FROM maj_rapide_reserve_ligne l JOIN t_famille s ON s.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID"
                + " WHERE l.maj_id = ?1 AND l.statut = 'VALIDEE' AND l.dt_SOURCE_DESACTIVEE IS NULL ORDER BY l.id")
                .setParameter(1, majId).getResultList();
        int faites = 0;
        JSONArray refusees = new JSONArray();
        for (Object[] r : rows) {
            String sourceId = texte(r[1]);
            String cip = MiseEnPlaceReserve.cip(texte(r[2]));
            /*
             * contre-verification du 13/12 : la desactivation du produit desactive ses stocks de TOUS les magasins ; le
             * stock est donc controle partout, lignes verrouillees jusqu'a la fin (une entree concurrente attend)
             */
            int[] st = stockTousMagasins(sourceId, empl);
            if (st[0] != 0 || st[1] != 0 || st[2] != 0) {
                refusees.put(new JSONObject().put("cip", cip).put("raison",
                        "stock " + st[0] + (st[1] != 0 ? ", réserve " + st[1] : "")
                                + (st[2] != 0 ? ", " + st[2] + " dans un autre magasin" : "")
                                + " : à remettre à 0 d'abord"));
                continue;
            }
            int attend = entier(em
                    .createNativeQuery("SELECT COUNT(*) FROM maj_rapide_reserve_ligne l"
                            + " JOIN maj_rapide_reserve m ON m.id = l.maj_id WHERE l.lg_FAMILLE_SOURCE_ID = ?1"
                            + " AND l.statut = 'A_VALIDER' AND m.statut = 'EN_COURS'")
                    .setParameter(1, sourceId).getSingleResult());
            if (attend > 0) {
                refusees.put(new JSONObject().put("cip", cip).put("raison", "encore dans une mise en place en cours"));
                continue;
            }
            String actifs = actifsAvantDesactivation(sourceId);
            if ("enable".equals(texte(r[3]))) {
                JSONObject d = produitService.desactiverProduitDesactive(sourceId, user);
                if (!d.optBoolean("success", false)) {
                    refusees.put(new JSONObject().put("cip", cip).put("raison", d.optString("msg", "refusée")));
                    continue;
                }
            }
            em.createNativeQuery(
                    "UPDATE maj_rapide_reserve_ligne SET dt_SOURCE_DESACTIVEE = NOW(), str_SOURCE_ACTIFS = ?1,"
                            + " dt_UPDATED = NOW() WHERE id = ?2")
                    .setParameter(1, actifs).setParameter(2, ((Number) r[0]).longValue()).executeUpdate();
            faites++;
        }
        LOG.log(Level.INFO, "miseEnPlace desactivation n={0} fiches={1} refus={2} user={3}",
                new Object[] { majId, faites, refusees.length(), user.getLgUSERID() });
        String msg = faites + " fiche" + (faites > 1 ? "s" : "") + " R désactivée" + (faites > 1 ? "s" : "")
                + (refusees.length() > 0 ? ", " + refusees.length() + " refusée(s)" : "") + ".";
        return new JSONObject().put("success", refusees.length() == 0).put("desactivees", faites)
                .put("refusees", refusees).put("msg", msg).put("message", msg);
    }

    // ------------------------------------------------------------------ recherche d'un principal

    /** Produits pouvant etre principal (hors fiches R), actifs d'abord, avec leur stock. */
    public JSONArray principaux(TUser user, String recherche) {
        String q = recherche == null ? "" : recherche.trim();
        JSONArray out = new JSONArray();
        if (q.length() < 2) {
            return out;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.str_STATUT,"
                + " (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + "  AND fs.lg_EMPLACEMENT_ID = ?3 AND fs.str_STATUT = 'enable' ORDER BY fs.lg_FAMILLE_STOCK_ID LIMIT 1),"
                + " (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + "  AND t.lg_EMPLACEMENT_ID = ?3 AND t.lg_TYPE_STOCK_ID = '2' LIMIT 1)"
                + " FROM t_famille f WHERE f.str_STATUT <> 'delete' AND (f.str_NAME LIKE ?1"
                + "  OR TRIM(REPLACE(f.int_CIP, CHAR(9), '')) LIKE ?2)"
                + " ORDER BY (f.str_STATUT = 'enable') DESC, f.str_NAME LIMIT 60").setParameter(1, "%" + q + "%")
                .setParameter(2, q + "%").setParameter(3, empl(user)).getResultList();
        for (Object[] r : rows) {
            if (MiseEnPlaceReserve.estFicheReserve(texte(r[1]), texte(r[2]))) {
                continue;
            }
            out.put(new JSONObject().put("id", texte(r[0])).put("cip", MiseEnPlaceReserve.cip(texte(r[1])))
                    .put("designation", texte(r[2])).put("actif", "enable".equals(texte(r[3])))
                    .put("rayon", entier(r[4])).put("reserve", entier(r[5])));
            if (out.length() >= 30) {
                break;
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ rapport

    /** Filtres de l'ecran (« Afficher ») : code -> libelle. Meme regle que MiseEnPlaceGrid.filtrer. */
    static final Map<String, String> FILTRES = new LinkedHashMap<>();
    static {
        FILTRES.put("", "Toutes les lignes");
        FILTRES.put("A_CONFIRMER", "À confirmer");
        FILTRES.put("SANS_PRINCIPAL", "Sans principal");
        FILTRES.put("PRET", "Prêtes");
        FILTRES.put("VALIDEE", "Validées");
        FILTRES.put("ECHEC", "Échecs");
    }

    /** Demande du 13/12 : une ligne retenue par le filtre de l'ecran (rapport et impression suivent le filtre). */
    static boolean retenue(JSONObject l, String filtre) {
        String st = l.optString("statut");
        switch (filtre == null ? "" : filtre) {
        case "A_CONFIRMER":
            return "A_VALIDER".equals(st) && MiseEnPlaceReserve.A_CONFIRMER.equals(l.optString("fiabilite"))
                    && !l.optBoolean("confirme");
        case "SANS_PRINCIPAL":
            return "A_VALIDER".equals(st) && l.optBoolean("sansPrincipal");
        case "PRET":
            return l.optBoolean("pret");
        case "VALIDEE":
            return MajRapideDocuments.VALIDEE.equals(st);
        case "ECHEC":
            return MajRapideDocuments.ECHEC.equals(st) || MajRapideDocuments.REPRISE.equals(st);
        default:
            return true;
        }
    }

    /** Lignes du detail retenues par le filtre ; null si la mise en place est introuvable. */
    private List<JSONObject> lignesFiltrees(JSONObject d, String filtre) {
        if (!d.optBoolean("success", false)) {
            return null;
        }
        List<JSONObject> lignes = new ArrayList<>();
        JSONArray a = d.getJSONArray("lignes");
        for (int i = 0; i < a.length(); i++) {
            if (retenue(a.getJSONObject(i), filtre)) {
                lignes.add(a.getJSONObject(i));
            }
        }
        return lignes;
    }

    static String filtreConnu(String filtre) {
        return filtre != null && FILTRES.containsKey(filtre) ? filtre : "";
    }

    /** Rapport Excel de la mise en place : une ligne par fiche R, avec ce qui a ete repris et ou. */
    public byte[] rapport(TUser user, int majId) throws IOException {
        return rapport(user, majId, "");
    }

    /** Rapport Excel des lignes retenues par le filtre de l'ecran (demande du 13/12). */
    public byte[] rapport(TUser user, int majId, String filtre) throws IOException {
        String f = filtreConnu(filtre);
        JSONObject d = detail(user, majId);
        List<JSONObject> lignes = lignesFiltrees(d, f);
        if (lignes == null) {
            return null;
        }
        Map<String, String> statuts = new LinkedHashMap<>();
        statuts.put("A_VALIDER", "À valider");
        statuts.put("VALIDEE", "Validée");
        statuts.put("ANNULEE", "Annulée");
        statuts.put("ECHEC", "Échec");
        statuts.put("REPRISE", "Échec repris");
        rest.report.excel.ClasseurExcel<JSONObject> c = new rest.report.excel.ClasseurExcel<JSONObject>("Mise en place")
                .titre("MISE EN PLACE DE LA RÉSERVE N° " + majId).critere("Opérateur", d.optString("operateur"))
                .critere("Créée le", d.optString("dtCreation")).critere("Lignes validées", d.optInt("validees"))
                .critere("Quantité reprise", d.optInt("quantite")).critere("Lignes", FILTRES.get(f))
                .texte("CIP fiche R", l -> l.optString("sourceCip"))
                .texte("Fiche R", l -> l.optString("sourceDesignation"))
                .nombre("Prix de vente fiche R", l -> l.isNull("sourcePrix") ? null : l.optInt("sourcePrix"))
                .nombre("Stock fiche R", l -> l.optInt("sourceVu"))
                .nombre("Stock du fichier", l -> l.isNull("sourceFichier") ? null : l.optInt("sourceFichier"))
                .texte("CIP principal", l -> l.optString("principalCip"))
                .texte("Produit principal", l -> l.optString("principalDesignation"))
                .nombre("Prix de vente principal", l -> l.isNull("principalPrix") ? null : l.optInt("principalPrix"))
                .texte("Correspondance", l -> l.optString("correspondance"))
                .texte("Fiabilité", l -> libelleFiabilite(l)).nombre("Rayon", l -> l.optInt("rayonVu"))
                .nombre("Réserve avant", l -> l.optInt("reserveVu"))
                .nombre("Quantité reprise", l -> l.isNull("qte") ? null : l.optInt("qte"))
                .nombre("Réserve après", l -> l.optInt("reserveApres"))
                .nombre("Total avant", l -> l.optInt("totalAvant")).nombre("Total après", l -> l.optInt("totalApres"))
                .texte("Statut", l -> statuts.getOrDefault(l.optString("statut"), l.optString("statut")))
                .texte("Observation", l -> l.optString("etat")).texte("Validée par", l -> l.optString("validePar"))
                .texte("Validée le", l -> l.optString("dtValidation"))
                .texte("Fiche R désactivée le", l -> l.optString("dtDesactivation"));
        return c.construire(lignes);
    }

    /**
     * Demande du 13/12 : impression (PDF) des lignes retenues par le filtre de l'ecran, A4 paysage ; null si la mise en
     * place est introuvable.
     */
    public byte[] impression(TUser user, int majId, String filtre) {
        String f = filtreConnu(filtre);
        JSONObject d = detail(user, majId);
        List<JSONObject> lignes = lignesFiltrees(d, f);
        if (lignes == null) {
            return null;
        }
        Map<String, String> statuts = new LinkedHashMap<>();
        statuts.put("A_VALIDER", "À valider");
        statuts.put("VALIDEE", "Validée");
        statuts.put("ANNULEE", "Annulée");
        statuts.put("ECHEC", "Échec");
        statuts.put("REPRISE", "Échec repris");
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        @SuppressWarnings("unchecked")
        List<Object> off = em.createNativeQuery("SELECT str_NOM_COMPLET FROM t_officine LIMIT 1").getResultList();
        e.officine = off.isEmpty() || off.get(0) == null ? "" : String.valueOf(off.get(0));
        e.titre = "MISE EN PLACE DE LA RÉSERVE N° " + majId;
        e.sousTitre = FILTRES.get(f) + " · " + lignes.size() + " ligne" + (lignes.size() > 1 ? "s" : "") + " · "
                + d.optString("operateur") + " · " + d.optString("dtCreation");
        e.imprimePar = (texte(user.getStrFIRSTNAME()) + " " + texte(user.getStrLASTNAME())).trim();
        e.entetes = new String[] { "CIP fiche R", "Fiche R", "PV fiche R", "Stock fiche R", "CIP principal",
                "Produit principal", "PV principal", "Correspondance", "Fiabilité", "Rayon", "Réserve après",
                "Total après", "Statut" };
        e.largeurs = new float[] { 6, 17, 5, 5, 6, 17, 5, 9, 6, 4, 5, 5, 10 };
        e.droite = new boolean[] { false, false, true, true, false, false, true, false, false, true, true, true,
                false };
        List<String[]> out = new ArrayList<>();
        for (JSONObject l : lignes) {
            String st = statuts.getOrDefault(l.optString("statut"), l.optString("statut"));
            if (l.optBoolean("pret")) {
                st = "Prête";
            }
            if (!l.optString("etat").isEmpty() && !MajRapideDocuments.VALIDEE.equals(l.optString("statut"))) {
                st += " · " + l.optString("etat");
            }
            boolean sans = l.optBoolean("sansPrincipal");
            out.add(new String[] { l.optString("sourceCip"), l.optString("sourceDesignation"),
                    l.isNull("sourcePrix") ? "" : String.valueOf(l.optInt("sourcePrix")),
                    String.valueOf(l.optInt("sourceVu")), l.optString("principalCip"),
                    l.optString("principalDesignation")
                            + (sans || l.optBoolean("principalActif") ? "" : " (désactivé)"),
                    l.isNull("principalPrix") ? "" : String.valueOf(l.optInt("principalPrix")),
                    l.optString("correspondance"), libelleFiabilite(l), String.valueOf(l.optInt("rayonVu")),
                    sans ? "" : String.valueOf(l.optInt("reserveApres")),
                    sans ? "" : String.valueOf(l.optInt("totalApres")), st });
        }
        return rest.report.pdf.TableauPdf.generer(e, out);
    }

    static String libelleFiabilite(JSONObject l) {
        String f = l.optString("fiabilite");
        if (MiseEnPlaceReserve.SANS_PRINCIPAL.equals(f)) {
            return "Sans principal";
        }
        if (MiseEnPlaceReserve.A_CONFIRMER.equals(f)) {
            return l.optBoolean("confirme") ? "Confirmée" : "À confirmer";
        }
        if (MiseEnPlaceReserve.MANUELLE.equals(f)) {
            return "Choisie";
        }
        return "Sûre";
    }
}
