package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import javax.persistence.Tuple;
import org.junit.jupiter.api.Test;

/**
 * Demande du 29/11 : une tranche de l'analyse comparative est la fusion des lignes brutes de ses sous-periodes. Regle
 * verifiee sur des milliers de jeux tires au hasard (graine fixe) : pour TOUT decoupage d'un ensemble de ventes en
 * periodes disjointes, la fusion des sommes par periode est, ligne a ligne et colonne a colonne, la somme faite en une
 * fois sur l'ensemble (regle du SUM en SQL : les valeurs nulles sont ignorees, la somme n'est nulle que si toutes le
 * sont). Les conversions en entiers se font apres, sur la somme : jamais une somme de valeurs deja tronquees.
 */
public class SourceBalanceFusionCoherenceTest {

    private static final String[] MODES = { "1", "2", "3", "4", "7", "MOOV", null };

    /** Une vente : sa periode, sa cle (type de vente, mode) et ses valeurs par colonne. */
    private static final class Vente {
        int periode;
        Map<String, Object> valeurs = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    }

    /** Ce que rendrait la requete GROUP BY sur ces ventes : une ligne par cle, sommes a la mode SQL. */
    private static List<Tuple> requete(List<Vente> ventes, String[] cles, String[] colonnes) {
        Map<String, Map<String, Object>> parCle = new TreeMap<>();
        for (Vente v : ventes) {
            StringBuilder cle = new StringBuilder();
            for (String c : cles) {
                cle.append(v.valeurs.get(c)).append('|');
            }
            Map<String, Object> l = parCle.get(cle.toString());
            if (l == null) {
                l = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
                for (String c : colonnes) {
                    l.put(c, v.valeurs.get(c));
                }
                parCle.put(cle.toString(), l);
                continue;
            }
            for (String c : colonnes) {
                if (Arrays.asList(cles).contains(c) || "libelle".equals(c)) {
                    continue;
                }
                Object a = l.get(c);
                Object b = v.valeurs.get(c);
                l.put(c, a == null ? b : b == null ? a : somme(a, b));
            }
        }
        List<Tuple> lignes = new ArrayList<>();
        for (Map<String, Object> l : parCle.values()) {
            lignes.add(new SourceBalance.LigneBalance(l));
        }
        return lignes;
    }

    private static String cle(Tuple t, String[] cles) {
        StringBuilder c = new StringBuilder();
        for (String k : cles) {
            c.append(t.get(k)).append('|');
        }
        return c.toString();
    }

    /** Les lignes par cle : l'ordre des lignes n'a pas de sens (pas plus que celui d'un GROUP BY sans ORDER BY). */
    private static Map<String, Tuple> parCle(List<Tuple> lignes, String[] cles) {
        Map<String, Tuple> m = new TreeMap<>();
        for (Tuple t : lignes) {
            m.put(cle(t, cles), t);
        }
        return m;
    }

    private static Object somme(Object a, Object b) {
        if (a instanceof BigDecimal) {
            return ((BigDecimal) a).add((BigDecimal) b);
        }
        return ((Long) a) + ((Long) b);
    }

    private static BigDecimal montant(Random r, int echelle) {
        if (r.nextInt(12) == 0) {
            return null; // colonne sans valeur sur cette vente
        }
        // zero, petits et grands montants, negatifs (annulations), decimales (TVA)
        long brut = r.nextInt(8) == 0 ? 0 : (long) (r.nextGaussian() * 50_000) + (r.nextInt(5) == 0 ? -20_000 : 0);
        return BigDecimal.valueOf(brut, echelle);
    }

    private static List<Vente> tirer(Random r, int nombre, int periodes) {
        List<Vente> ventes = new ArrayList<>();
        for (int i = 0; i < nombre; i++) {
            Vente v = new Vente();
            v.periode = r.nextInt(periodes);
            v.valeurs.put("typeVente", r.nextInt(3) == 0 ? 1 : 0);
            v.valeurs.put("typeReglement", MODES[r.nextInt(MODES.length)]);
            for (String c : SourceBalance.COLONNES_VENTES) {
                if (!c.equals("typeVente") && !c.equals("typeReglement")) {
                    v.valeurs.put(c, montant(r, c.toLowerCase().contains("tva") ? 2 : 0));
                }
            }
            ventes.add(v);
        }
        return ventes;
    }

    private static List<Vente> dePeriode(List<Vente> ventes, int p) {
        List<Vente> l = new ArrayList<>();
        for (Vente v : ventes) {
            if (v.periode == p) {
                l.add(v);
            }
        }
        return l;
    }

    @Test
    public void laFusionDesPeriodesEgaleLaRequeteSurLaReunion() {
        Random r = new Random(29112026L);
        for (int cas = 0; cas < 3000; cas++) {
            int periodes = 1 + r.nextInt(14); // un mois seul, une annee, une semaine de jours...
            List<Vente> ventes = tirer(r, r.nextInt(60), periodes);
            List<SourceBalance> sources = new ArrayList<>();
            BigDecimal retirer = null;
            BigDecimal acc = null;
            BigDecimal achats = null;
            for (int p = 0; p < periodes; p++) {
                List<Vente> vp = dePeriode(ventes, p);
                BigDecimal[] aRetirer = r.nextInt(3) == 0 ? null
                        : new BigDecimal[] { BigDecimal.valueOf(r.nextInt(5000)), BigDecimal.valueOf(r.nextInt(800)) };
                BigDecimal achat = r.nextInt(4) == 0 ? null : BigDecimal.valueOf(r.nextInt(900_000), r.nextInt(3));
                if (aRetirer != null) {
                    retirer = retirer == null ? aRetirer[0] : retirer.add(aRetirer[0]);
                    acc = acc == null ? aRetirer[1] : acc.add(aRetirer[1]);
                }
                achats = achat == null ? achats : achats == null ? achat : achats.add(achat);
                sources.add(new SourceBalance(requete(vp, SourceBalance.CLES_VENTES, SourceBalance.COLONNES_VENTES),
                        Collections.emptyList(), aRetirer, achat, Collections.emptyList()));
            }
            SourceBalance fusion = SourceBalance.fusionner(sources);
            List<Tuple> attendu = requete(ventes, SourceBalance.CLES_VENTES, SourceBalance.COLONNES_VENTES);
            assertEquals(attendu.size(), fusion.getVentes().size(), "cas " + cas + " : nombre de lignes");
            for (int i = 0; i < attendu.size(); i++) {
                for (String c : SourceBalance.COLONNES_VENTES) {
                    Object a = attendu.get(i).get(c);
                    Object f = parCle(fusion.getVentes(), SourceBalance.CLES_VENTES)
                            .get(cle(attendu.get(i), SourceBalance.CLES_VENTES)).get(c);
                    assertEquals(a == null ? null : a.toString(), f == null ? null : f.toString(),
                            "cas " + cas + " ligne " + i + " colonne " + c);
                }
            }
            if (retirer == null) {
                assertNull(fusion.getARetirer(), "cas " + cas + " : rien a retirer");
            } else {
                assertEquals(retirer, fusion.getARetirer()[0], "cas " + cas);
                assertEquals(acc, fusion.getARetirer()[1], "cas " + cas);
            }
            assertEquals(achats, fusion.getAchats(), "cas " + cas + " : achats");
        }
    }

    @Test
    public void lesReglementsGardentLeLibelleEtAdditionnentLesComptes() {
        Random r = new Random(2911L);
        for (int cas = 0; cas < 2000; cas++) {
            int periodes = 1 + r.nextInt(12);
            List<Vente> ventes = new ArrayList<>();
            for (int i = 0; i < r.nextInt(40); i++) {
                Vente v = new Vente();
                v.periode = r.nextInt(periodes);
                String mode = MODES[r.nextInt(MODES.length - 1)];
                v.valeurs.put("typeReglement", mode);
                v.valeurs.put("typeVente", r.nextBoolean() ? "1" : "2");
                v.valeurs.put("libelle", "Mode " + mode);
                for (String c : new String[] { "flaged_amount", "montant", "montant_attendu", "ug_amount",
                        "ug_amount_net", "amount_non_ca" }) {
                    v.valeurs.put(c, BigDecimal.valueOf(r.nextInt(100_000) - 10_000));
                }
                v.valeurs.put("ventes", (long) (1 + r.nextInt(3)));
                ventes.add(v);
            }
            List<SourceBalance> sources = new ArrayList<>();
            for (int p = 0; p < periodes; p++) {
                sources.add(new SourceBalance(Collections.emptyList(),
                        requete(dePeriode(ventes, p), SourceBalance.CLES_REGLEMENTS, SourceBalance.COLONNES_REGLEMENTS),
                        null, null, Collections.emptyList()));
            }
            List<Tuple> attendu = requete(ventes, SourceBalance.CLES_REGLEMENTS, SourceBalance.COLONNES_REGLEMENTS);
            List<Tuple> fusion = SourceBalance.fusionner(sources).getReglements();
            assertEquals(attendu.size(), fusion.size(), "cas " + cas);
            for (int i = 0; i < attendu.size(); i++) {
                for (String c : SourceBalance.COLONNES_REGLEMENTS) {
                    assertEquals(String.valueOf(attendu.get(i).get(c)),
                            String.valueOf(parCle(fusion, SourceBalance.CLES_REGLEMENTS)
                                    .get(cle(attendu.get(i), SourceBalance.CLES_REGLEMENTS)).get(c)),
                            "cas " + cas + " colonne " + c);
                }
                // le compte de ventes reste un entier long, comme COUNT en SQL
                assertEquals(Long.class, fusion.get(i).get("ventes").getClass());
            }
        }
    }

    @Test
    public void uneSeuleSourceEstRendueTelleQuelle() {
        Map<String, Object> l = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        l.put("typeMvtCaisse", "3");
        l.put("montantTTC", new BigDecimal("1250.50"));
        l.put("nombre", 4L);
        SourceBalance s = new SourceBalance(null, null, null, null,
                Collections.singletonList(new SourceBalance.LigneBalance(l)));
        SourceBalance f = SourceBalance
                .fusionner(Arrays.asList(s, null, new SourceBalance(null, null, null, null, null)));
        assertEquals(1, f.getAutresMouvements().size());
        assertEquals(new BigDecimal("1250.50"), f.getAutresMouvements().get(0).get("montantTTC", BigDecimal.class));
        assertEquals(4L, f.getAutresMouvements().get(0).get("nombre"));
        assertNull(f.getAchats());
        assertNull(f.getARetirer());
    }
}
