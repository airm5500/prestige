package rest.service.impl;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Plan du 17/12, point 5 : regles, sans base, de la desactivation des articles invendus par lot.
 * <ul>
 * <li>reponse Q3 : seuls les produits actifs dont le stock est NUL sur tous les emplacements sont desactives (la
 * desactivation vaut pour toute l'officine) ; un produit avec du stock (positif ou negatif) est compte a part et garde
 * ;</li>
 * <li>un produit deja inactif n'entre pas dans le lot : l'annulation ne le reactivera pas ;</li>
 * <li>reponse Q4 : l'annulation reactive exactement les produits du lot encore desactives ; un produit reactive ou
 * supprime entre-temps n'est pas touche.</li>
 * </ul>
 */
public final class DesactivationInvendus {

    public static final String ACTIF = "enable";
    public static final String INACTIF = "disable";

    private DesactivationInvendus() {
    }

    /**
     * Produit candidat : identifiant, statut de la fiche, stock « hors compensation » : somme des valeurs absolues des
     * stocks par emplacement, nulle seulement si chaque emplacement est a 0 (contre-verification Codex du 18/12 : +5 et
     * -5 ne font pas un stock nul).
     */
    public static final class Candidat {
        final String id;
        final String statut;
        final long stock;

        public Candidat(String id, String statut, long stock) {
            this.id = id;
            this.statut = statut;
            this.stock = stock;
        }

        /** Candidat a partir des stocks de chaque emplacement. */
        public static Candidat parEmplacements(String id, String statut, long... stocks) {
            long s = 0;
            for (long v : stocks) {
                s += Math.abs(v);
            }
            return new Candidat(id, statut, s);
        }
    }

    /** Partage du resultat de la recherche. */
    public static final class Partage {
        public final List<String> aDesactiver = new ArrayList<>();
        public final List<String> avecStock = new ArrayList<>();
        public final List<String> dejaInactifs = new ArrayList<>();
    }

    /** Partage des candidats (un produit present deux fois ne compte qu'une fois, dans l'ordre du resultat). */
    public static Partage partager(Collection<Candidat> candidats) {
        Map<String, Candidat> uniques = new LinkedHashMap<>();
        for (Candidat c : candidats) {
            if (c != null && c.id != null) {
                uniques.putIfAbsent(c.id, c);
            }
        }
        Partage p = new Partage();
        for (Candidat c : uniques.values()) {
            if (!ACTIF.equalsIgnoreCase(c.statut)) {
                p.dejaInactifs.add(c.id);
            } else if (c.stock != 0) {
                p.avecStock.add(c.id);
            } else {
                p.aDesactiver.add(c.id);
            }
        }
        return p;
    }

    /**
     * Produits du lot a reactiver : ceux encore desactives (statut actuel « disable ») dont ce lot est la derniere
     * desactivation non annulee (contre-verification Codex du 18/12 : un produit reactive puis desactive par un lot
     * plus recent reste desactive quand on annule l'ancien lot).
     */
    public static List<String> aReactiver(String lotId, Collection<String> lot, Map<String, String> statutsActuels,
            Map<String, String> dernierLot) {
        List<String> l = new ArrayList<>();
        for (String id : lot) {
            if (INACTIF.equalsIgnoreCase(statutsActuels.get(id))
                    && (dernierLot.get(id) == null || lotId.equals(dernierLot.get(id)))) {
                l.add(id);
            }
        }
        return l;
    }

    /** Texte du bouton arme : « Désactiver 37 produits ? (12 avec stock gardés) ». */
    public static String question(int aDesactiver, int avecStock) {
        return "Désactiver " + aDesactiver + " produit" + (aDesactiver > 1 ? "s" : "") + " ?"
                + (avecStock > 0 ? " (" + avecStock + " avec stock gardé" + (avecStock > 1 ? "s" : "") + ")" : "");
    }
}
