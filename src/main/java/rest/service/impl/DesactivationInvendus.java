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

    /** Produit candidat : identifiant, statut de la fiche, stock total (tous emplacements). */
    public static final class Candidat {
        final String id;
        final String statut;
        final long stock;

        public Candidat(String id, String statut, long stock) {
            this.id = id;
            this.statut = statut;
            this.stock = stock;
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

    /** Produits du lot a reactiver : ceux encore desactives (statut actuel « disable »). */
    public static List<String> aReactiver(Collection<String> lot, Map<String, String> statutsActuels) {
        List<String> l = new ArrayList<>();
        for (String id : lot) {
            if (INACTIF.equalsIgnoreCase(statutsActuels.get(id))) {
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
