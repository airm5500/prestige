package rest.service.impl.grossiste;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 03/12, point 5 : regle de la bascule du grossiste principal d'une selection de produits (menu Grossiste,
 * onglet « Mise à jour grossiste »). Classe pure, sans base : le service lit les donnees, cette classe decide, le
 * service ecrit ce qui est decide.
 * <ul>
 * <li>le grossiste principal est porte par t_famille.lg_GROSSISTE_ID ; la fiche du produit chez un grossiste (son code
 * article) par t_famille_grossiste ;</li>
 * <li>produit sans fiche chez le nouveau grossiste : la fiche est creee avec le meme code (le CIP du produit) ;</li>
 * <li>fiche existante mais desactivee : elle est reactivee (sinon la suggestion ignore le produit : « Couple
 * produit-grossiste désactivé ») ;</li>
 * <li>code deja porte, chez le nouveau grossiste, par la fiche active d'un autre produit actif : echec (deux produits
 * avec le meme code chez un grossiste rendraient l'import des BL et la commande ambigus) ;</li>
 * <li>produit introuvable ou desactive : echec ; produit deja chez ce grossiste : ignore, rien n'est touche ;</li>
 * <li>les produits detail (deconditionnes) suivent leur parent, comme dans la fiche article.</li>
 * </ul>
 */
public final class BasculeGrossiste {

    public static final String STATUT_ACTIF = "enable";

    private BasculeGrossiste() {
    }

    /** Issue d'un produit. */
    public enum Issue {
        /** Succes : la fiche chez le nouveau grossiste existait deja, active. */
        FICHE_EXISTANTE(true),
        /** Succes : fiche creee avec le code du produit. */
        FICHE_CREEE(true),
        /** Succes : fiche existante reactivee. */
        FICHE_REACTIVEE(true),
        /** Ignore : le produit a deja ce grossiste principal. */
        DEJA(false),
        /** Echecs. */
        INTROUVABLE(false), INACTIF(false), CODE_VIDE(false), CODE_PRIS(false);

        public final boolean succes;

        Issue(boolean succes) {
            this.succes = succes;
        }

        public boolean echec() {
            return !succes && this != DEJA;
        }
    }

    /** Un produit tel que lu en base. */
    public static final class Produit {
        public final String id;
        public final String cip;
        public final String nom;
        public final String statut;
        public final String grossisteId;
        /** Produits detail actifs (deconditionnes) dont il est le parent. */
        public final List<Produit> details = new ArrayList<>();

        public Produit(String id, String cip, String nom, String statut, String grossisteId) {
            this.id = id;
            this.cip = cip;
            this.nom = nom;
            this.statut = statut;
            this.grossisteId = grossisteId;
        }

        public String libelle() {
            return (StringUtils.trimToEmpty(cip) + " " + StringUtils.trimToEmpty(nom)).trim();
        }
    }

    /** Fiche d'un produit chez le nouveau grossiste (t_famille_grossiste). */
    public static final class Fiche {
        public final String id;
        public final String familleId;
        public final String code;
        public final String statut;

        public Fiche(String id, String familleId, String code, String statut) {
            this.id = id;
            this.familleId = familleId;
            this.code = code;
            this.statut = statut;
        }

        boolean active() {
            return STATUT_ACTIF.equals(statut);
        }
    }

    /** Decision prise pour un produit (et ses details). */
    public static final class Decision {
        public final String id;
        public final Produit produit;
        public final Issue issue;
        /** Code de la fiche chez le nouveau grossiste (succes). */
        public final String code;
        /** Fiche a reactiver (FICHE_REACTIVEE), sinon null. */
        public final Fiche fiche;
        public final String motif;
        /** Decisions des produits detail (seulement si le parent reussit). */
        public final List<Decision> details;

        Decision(String id, Produit produit, Issue issue, String code, Fiche fiche, String motif,
                List<Decision> details) {
            this.id = id;
            this.produit = produit;
            this.issue = issue;
            this.code = code;
            this.fiche = fiche;
            this.motif = motif;
            this.details = details == null ? Collections.emptyList() : details;
        }

        /** Le produit (et ses details) change de grossiste principal. */
        public boolean change() {
            return issue.succes;
        }
    }

    /**
     * Decide pour chaque produit demande (doublons retires, ordre garde).
     *
     * @param demandes
     *            identifiants choisis a l'ecran
     * @param produits
     *            produits lus en base (absents : introuvables)
     * @param cibleId
     *            nouveau grossiste principal
     * @param fiches
     *            fiche de chaque produit (parent ou detail) chez le nouveau grossiste, tout statut, par produit
     * @param codesActifs
     *            codes deja portes chez le nouveau grossiste par une fiche active d'un produit actif : code → (produit
     *            → libelle). La table est completee au fil des decisions (codes reserves par ce lot).
     * @param nomGrossiste
     *            libelle du nouveau grossiste, pour les motifs
     */
    public static List<Decision> decider(List<String> demandes, Map<String, Produit> produits, String cibleId,
            Map<String, Fiche> fiches, Map<String, Map<String, String>> codesActifs, String nomGrossiste) {
        Map<String, Map<String, String>> pris = new HashMap<>();
        codesActifs.forEach((k, v) -> pris.put(k, new LinkedHashMap<>(v)));
        List<Decision> res = new ArrayList<>();
        Set<String> vus = new LinkedHashSet<>();
        for (String id : demandes) {
            if (id == null || !vus.add(id)) {
                continue;
            }
            res.add(deciderUn(id, produits.get(id), cibleId, fiches, pris, nomGrossiste));
        }
        return res;
    }

    private static Decision deciderUn(String id, Produit p, String cibleId, Map<String, Fiche> fiches,
            Map<String, Map<String, String>> pris, String nomGrossiste) {
        if (p == null) {
            return new Decision(id, null, Issue.INTROUVABLE, null, null, "Produit introuvable", null);
        }
        if (!STATUT_ACTIF.equals(p.statut)) {
            return new Decision(id, p, Issue.INACTIF, null, null, "Produit désactivé", null);
        }
        if (cibleId.equals(p.grossisteId)) {
            return new Decision(id, p, Issue.DEJA, null, null, "Déjà chez ce grossiste", null);
        }
        Set<String> famille = new HashSet<>();
        famille.add(p.id);
        p.details.forEach(d -> famille.add(d.id));
        Decision parent = tenter(p, fiches, pris, famille, nomGrossiste);
        if (!parent.issue.succes) {
            return parent;
        }
        List<Decision> details = new ArrayList<>();
        for (Produit d : p.details) {
            Decision dd = tenter(d, fiches, pris, famille, nomGrossiste);
            if (!dd.issue.succes) {
                return new Decision(id, p, dd.issue, null, null, "Produit détail " + d.libelle() + " : " + dd.motif,
                        null);
            }
            details.add(dd);
        }
        /* tout reussit : les codes sont reserves pour la suite du lot */
        reserver(pris, parent, p);
        for (int i = 0; i < details.size(); i++) {
            reserver(pris, details.get(i), p.details.get(i));
        }
        return new Decision(id, p, parent.issue, parent.code, parent.fiche, null, details);
    }

    private static void reserver(Map<String, Map<String, String>> pris, Decision d, Produit p) {
        pris.computeIfAbsent(d.code, k -> new LinkedHashMap<>()).put(p.id, p.libelle());
    }

    /** Issue de la fiche d'un produit chez le nouveau grossiste, sans rien reserver. */
    private static Decision tenter(Produit p, Map<String, Fiche> fiches, Map<String, Map<String, String>> pris,
            Set<String> famille, String nomGrossiste) {
        Fiche f = fiches.get(p.id);
        if (f != null && f.active() && StringUtils.isNotBlank(f.code)) {
            return new Decision(p.id, p, Issue.FICHE_EXISTANTE, f.code, null, null, null);
        }
        String code = f != null && StringUtils.isNotBlank(f.code) ? f.code.trim() : StringUtils.trimToEmpty(p.cip);
        if (code.isEmpty()) {
            return new Decision(p.id, p, Issue.CODE_VIDE, null, null, "Produit sans code CIP", null);
        }
        Map<String, String> porteurs = pris.getOrDefault(code, Collections.emptyMap());
        for (Map.Entry<String, String> e : porteurs.entrySet()) {
            if (!famille.contains(e.getKey())) {
                return new Decision(p.id, p, Issue.CODE_PRIS, null, null, "Code " + code + " déjà utilisé chez "
                        + StringUtils.trimToEmpty(nomGrossiste) + " par " + e.getValue(), null);
            }
        }
        return new Decision(p.id, p, f == null ? Issue.FICHE_CREEE : Issue.FICHE_REACTIVEE, code, f, null, null);
    }

    /** Compteurs du rapport : demandes = succes + echecs + ignores. */
    public static final class Bilan {
        public int demandes;
        public int succes;
        public int echecs;
        public int ignores;
        public int fichesCreees;
        public int fichesReactivees;
        public int details;
    }

    public static Bilan bilan(List<Decision> decisions) {
        Bilan b = new Bilan();
        for (Decision d : decisions) {
            b.demandes++;
            if (d.issue.succes) {
                b.succes++;
            } else if (d.issue == Issue.DEJA) {
                b.ignores++;
            } else {
                b.echecs++;
            }
            if (d.issue.succes) {
                List<Decision> toutes = new ArrayList<>();
                toutes.add(d);
                toutes.addAll(d.details);
                b.details += d.details.size();
                for (Decision x : toutes) {
                    if (x.issue == Issue.FICHE_CREEE) {
                        b.fichesCreees++;
                    } else if (x.issue == Issue.FICHE_REACTIVEE) {
                        b.fichesReactivees++;
                    }
                }
            }
        }
        return b;
    }
}
