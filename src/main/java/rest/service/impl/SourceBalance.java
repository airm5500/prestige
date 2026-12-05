package rest.service.impl;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import javax.persistence.Tuple;
import javax.persistence.TupleElement;

/**
 * Les lignes brutes d'une balance vente / caisse sur une periode : ce que rendent ses requetes (ventes par type de
 * vente et mode, reglements par mode, montant a retirer, achats, autres mouvements de caisse), AVANT toute conversion
 * ou arrondi.
 *
 * <p>
 * Demande du 29/11 (analyse comparative sur trois ans) : chaque requete n'est faite que de SOMMES et de COMPTES, sur
 * des ventes rangees chacune a une seule date. Deux periodes disjointes donnent donc, ligne a ligne, les memes sommes
 * que leur reunion. L'analyse calcule deja les 36 mois pour son graphique : chaque annee est la fusion de ses douze
 * mois, au lieu d'une requete annuelle qui refaisait le meme travail (et dont la table de travail debordait de la
 * memoire). Les conversions en entiers et les regles de la balance (UG, part signalee, hors CA) s'appliquent ENSUITE,
 * une seule fois, sur les sommes fusionnees : exactement comme sur le resultat d'une requete unique.
 * </p>
 */
public final class SourceBalance {

    /** Colonnes de regroupement de chaque requete : les autres colonnes numeriques s'additionnent. */
    static final String[] CLES_VENTES = { "typeVente", "typeReglement" };
    static final String[] CLES_REGLEMENTS = { "typeReglement", "typeVente" };
    static final String[] CLES_AUTRES = { "typeMvtCaisse" };
    /** Toutes les colonnes lues de chaque requete (alias de BALANCE_SQL_QUERY, TYPE_REGELEMENT_QUERY, OTHER_MVT). */
    static final String[] COLONNES_VENTES = { "typeVente", "typeReglement", "montantTTC", "montantNet", "montantCredit",
            "montantRemise", "flagedAmount", "montantRegle", "montantPaye", "montantDiffere", "montantTTCDetatil",
            "montantTTCDetatilReal", "montantAchat", "montantUg", "montantAchatDetatilToRemove",
            "montantTTCDetatilToRemove", "montantTva", "montantAchatUg", "montantRemiseDetail", "montantTvaUg",
            "totalVente", "avoidAmount", "montantAcc" };
    static final String[] COLONNES_REGLEMENTS = { "typeReglement", "typeVente", "libelle", "flaged_amount", "montant",
            "montant_attendu", "ug_amount", "ug_amount_net", "amount_non_ca", "ventes" };
    static final String[] COLONNES_AUTRES = { "typeMvtCaisse", "montantTTC", "nombre", "montantEsp" };
    /** Colonnes reprises telles quelles (dependantes de la cle) : le libelle du mode. */
    private static final java.util.Set<String> RECOPIEES = new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER);

    static {
        RECOPIEES.add("libelle");
    }

    private final List<Tuple> ventes;
    private final List<Tuple> reglements;
    /** Le montant et la part signalee a retirer des ventes comptant ; null quand la regle ne s'applique pas. */
    private final BigDecimal[] aRetirer;
    private final BigDecimal achats;
    private final List<Tuple> autresMouvements;
    /**
     * Plan du 29/11, point 1 : faux si une des lectures a echoue (elle rend alors une liste vide ou null, comme avant).
     * Une source incomplete n'est jamais gardee pour etre reprise.
     */
    private final boolean complete;

    public SourceBalance(List<Tuple> ventes, List<Tuple> reglements, BigDecimal[] aRetirer, BigDecimal achats,
            List<Tuple> autresMouvements) {
        this(ventes, reglements, aRetirer, achats, autresMouvements, true);
    }

    public SourceBalance(List<Tuple> ventes, List<Tuple> reglements, BigDecimal[] aRetirer, BigDecimal achats,
            List<Tuple> autresMouvements, boolean complete) {
        this.complete = complete;
        this.ventes = ventes == null ? Collections.emptyList() : ventes;
        this.reglements = reglements == null ? Collections.emptyList() : reglements;
        this.aRetirer = aRetirer;
        this.achats = achats;
        this.autresMouvements = autresMouvements == null ? Collections.emptyList() : autresMouvements;
    }

    public boolean isComplete() {
        return complete;
    }

    public List<Tuple> getVentes() {
        return ventes;
    }

    public List<Tuple> getReglements() {
        return reglements;
    }

    public BigDecimal[] getARetirer() {
        return aRetirer;
    }

    public BigDecimal getAchats() {
        return achats;
    }

    public List<Tuple> getAutresMouvements() {
        return autresMouvements;
    }

    /**
     * La source de la reunion de periodes DISJOINTES : lignes de meme cle additionnees colonne par colonne, avec la
     * regle de SUM en SQL (une valeur nulle est ignoree, la somme n'est nulle que si toutes le sont).
     */
    public static SourceBalance fusionner(List<SourceBalance> sources) {
        List<List<Tuple>> ventes = new ArrayList<>();
        List<List<Tuple>> reglements = new ArrayList<>();
        List<List<Tuple>> autres = new ArrayList<>();
        BigDecimal[] aRetirer = null;
        BigDecimal achats = null;
        boolean complete = true;
        for (SourceBalance s : sources) {
            if (s == null) {
                continue;
            }
            complete &= s.complete;
            ventes.add(s.ventes);
            reglements.add(s.reglements);
            autres.add(s.autresMouvements);
            if (s.aRetirer != null) {
                aRetirer = aRetirer == null ? new BigDecimal[2] : aRetirer;
                aRetirer[0] = somme(aRetirer[0], s.aRetirer[0]);
                aRetirer[1] = somme(aRetirer[1], s.aRetirer[1]);
            }
            achats = somme(achats, s.achats);
        }
        return new SourceBalance(fusionnerLignes(ventes, CLES_VENTES, COLONNES_VENTES),
                fusionnerLignes(reglements, CLES_REGLEMENTS, COLONNES_REGLEMENTS), aRetirer, achats,
                fusionnerLignes(autres, CLES_AUTRES, COLONNES_AUTRES), complete);
    }

    /** Les lignes de meme cle additionnees ; l'ordre est celui de la cle, comme le rendrait un GROUP BY. */
    static List<Tuple> fusionnerLignes(List<List<Tuple>> listes, String[] cles, String[] colonnes) {
        Map<String, Map<String, Object>> parCle = new TreeMap<>();
        for (List<Tuple> liste : listes) {
            for (Tuple t : liste) {
                StringBuilder cle = new StringBuilder();
                for (String c : cles) {
                    Object v = t.get(c);
                    cle.append(v == null ? "<nul>" : String.valueOf(v)).append('|');
                }
                Map<String, Object> cumul = parCle.get(cle.toString());
                if (cumul == null) {
                    cumul = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
                    for (String c : colonnes) {
                        cumul.put(c, t.get(c));
                    }
                    parCle.put(cle.toString(), cumul);
                    continue;
                }
                for (String c : colonnes) {
                    if (estCle(c, cles) || RECOPIEES.contains(c)) {
                        if (cumul.get(c) == null) {
                            cumul.put(c, t.get(c));
                        }
                    } else {
                        cumul.put(c, sommeObjet(cumul.get(c), t.get(c)));
                    }
                }
            }
        }
        List<Tuple> resultat = new ArrayList<>();
        for (Map<String, Object> valeurs : parCle.values()) {
            resultat.add(new LigneBalance(valeurs));
        }
        return resultat;
    }

    private static boolean estCle(String colonne, String[] cles) {
        for (String c : cles) {
            if (c.equalsIgnoreCase(colonne)) {
                return true;
            }
        }
        return false;
    }

    static BigDecimal somme(BigDecimal a, BigDecimal b) {
        if (a == null) {
            return b;
        }
        return b == null ? a : a.add(b);
    }

    /** La somme SQL de deux valeurs d'une meme colonne, dans le type rendu par la base. */
    static Object sommeObjet(Object a, Object b) {
        if (a == null) {
            return b;
        }
        if (b == null) {
            return a;
        }
        if (a instanceof BigDecimal || b instanceof BigDecimal) {
            return enDecimal(a).add(enDecimal(b));
        }
        if (a instanceof Long || b instanceof Long) {
            return ((Number) a).longValue() + ((Number) b).longValue();
        }
        if (a instanceof Integer && b instanceof Integer) {
            return (Integer) a + (Integer) b;
        }
        if (a instanceof Number && b instanceof Number) {
            return ((Number) a).doubleValue() + ((Number) b).doubleValue();
        }
        throw new IllegalArgumentException("colonne non additionnable : " + a.getClass() + " / " + b.getClass());
    }

    private static BigDecimal enDecimal(Object o) {
        if (o instanceof BigDecimal) {
            return (BigDecimal) o;
        }
        if (o instanceof Long || o instanceof Integer || o instanceof Short || o instanceof Byte) {
            return BigDecimal.valueOf(((Number) o).longValue());
        }
        return new BigDecimal(String.valueOf(o));
    }

    /** Une ligne fusionnee, lue comme une ligne de requete (par alias). */
    static final class LigneBalance implements Tuple {

        private final Map<String, Object> valeurs;

        LigneBalance(Map<String, Object> valeurs) {
            this.valeurs = valeurs;
        }

        @Override
        public <X> X get(TupleElement<X> element) {
            return element.getJavaType().cast(valeurs.get(element.getAlias()));
        }

        @Override
        public <X> X get(String alias, Class<X> type) {
            return type.cast(valeurs.get(alias));
        }

        @Override
        public Object get(String alias) {
            return valeurs.get(alias);
        }

        @Override
        public <X> X get(int i, Class<X> type) {
            return type.cast(get(i));
        }

        @Override
        public Object get(int i) {
            return new ArrayList<>(valeurs.values()).get(i);
        }

        @Override
        public Object[] toArray() {
            return valeurs.values().toArray();
        }

        @Override
        public List<TupleElement<?>> getElements() {
            List<TupleElement<?>> elements = new ArrayList<>();
            for (Map.Entry<String, Object> e : valeurs.entrySet()) {
                final String alias = e.getKey();
                final Class<?> type = e.getValue() == null ? Object.class : e.getValue().getClass();
                elements.add(new TupleElement<Object>() {
                    @SuppressWarnings("unchecked")
                    @Override
                    public Class<? extends Object> getJavaType() {
                        return (Class<Object>) type;
                    }

                    @Override
                    public String getAlias() {
                        return alias;
                    }
                });
            }
            return elements;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof LigneBalance && Objects.equals(valeurs, ((LigneBalance) o).valeurs);
        }

        @Override
        public int hashCode() {
            return valeurs.hashCode();
        }

        @Override
        public String toString() {
            return valeurs.toString();
        }
    }
}
