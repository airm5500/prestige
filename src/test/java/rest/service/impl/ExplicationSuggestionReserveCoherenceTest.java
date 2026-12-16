package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Random;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

import dal.TMouvementReserve;
import dal.TSuggestionReserve;

/**
 * Plan du 15/12, points 8 et 9 : explications d'une ligne de suggestion de reserve. Regles verifiees sur des milliers
 * de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>declencheur : il manque max(0, objectif - rayon), on propose la quantite figee, « negatif » si et seulement si le
 * rayon l'etait, « Maintenant » si et seulement si le stock actuel est connu, texte court de 60 caracteres au plus
 * ;</li>
 * <li>historique : chaque mouvement apparait une fois (ventes consecutives regroupees, leur somme conservee), ordre
 * chronologique, rayon et reserve de chaque ligne = derniere valeur connue, conclusion « rien a envoyer » si et
 * seulement si la reserve est a 0 (reserve -> rayon, ligne non traitee), « ne contient plus que N » si et seulement si
 * 0 &lt; reserve &lt; quantite retenue ;</li>
 * <li>motif « Rien a envoyer » : commence toujours ainsi, 255 caracteres au plus (taille de la colonne).</li>
 * </ul>
 */
class ExplicationSuggestionReserveCoherenceTest {

    private static final long T0 = 1_765_000_000_000L;

    @Test
    void declencheurSuitLaRegleDeCalcul() {
        Random r = new Random(15122026L);
        for (int i = 0; i < 20_000; i++) {
            boolean rayonVersReserve = r.nextInt(5) == 0;
            String cat = rayonVersReserve ? TSuggestionReserve.CATEGORIE_RESERVE : TSuggestionReserve.CATEGORIE_RAYON;
            int rayon = r.nextInt(4) == 0 ? -r.nextInt(500) : r.nextInt(r.nextBoolean() ? 20 : 100_000);
            int reserve = r.nextInt(5) == 0 ? 0 : r.nextInt(r.nextBoolean() ? 20 : 100_000);
            int objectif = r.nextInt(5) == 0 ? 0 : r.nextInt(r.nextBoolean() ? 20 : 100_000);
            int propose = rayonVersReserve ? Math.max(0, rayon - objectif)
                    : Math.min(reserve, Math.max(0, objectif - rayon));
            boolean actuel = r.nextBoolean();
            Integer ra = actuel ? r.nextInt(1000) - 100 : null, re = actuel ? r.nextInt(1000) : null;
            String[] d = ExplicationSuggestionReserve.declencheur(cat, rayon, reserve, objectif, propose,
                    new Date(T0 + r.nextInt(1_000_000) * 60_000L), ra, re);
            String cas = cat + " rayon=" + rayon + " reserve=" + reserve + " objectif=" + objectif;
            assertTrue(d[0].length() <= 60, cas + " court trop long : " + d[0]);
            assertTrue(d[0].endsWith(" " + propose), cas + " : " + d[0]);
            assertTrue(d[1].contains("rayon " + rayon + ", réserve " + reserve + ", objectif rayon " + objectif + "."),
                    cas + " : " + d[1]);
            assertFalse(d[1].contains("seuil"), d[1]);
            if (!rayonVersReserve) {
                assertTrue(d[1].contains("il manque " + Math.max(0, objectif - rayon) + " ;"), cas + " : " + d[1]);
                assertTrue(d[1].contains("on propose " + propose + " "), cas + " : " + d[1]);
                assertEquals(rayon < 0, d[1].contains("rayon est négatif"), cas + " : " + d[1]);
                if (rayon < 0) {
                    assertTrue(d[1].contains(" : " + (-rayon) + (rayon < -1 ? " boîtes" : " boîte") + " sont sorties"),
                            d[1]);
                }
            } else {
                assertTrue(d[1].contains("ranger " + propose + " en réserve"), cas + " : " + d[1]);
            }
            assertEquals(actuel, d[1].contains(" Maintenant : rayon " + ra + ", réserve " + re + "."), d[1]);
        }
    }

    /** Un evenement tire au hasard, a une minute distincte. */
    private static final class Ev {
        final long minute;
        ExplicationSuggestionReserve.MouvementReserve res;
        ExplicationSuggestionReserve.MouvementRayon ray;
        boolean creation;

        Ev(long minute) {
            this.minute = minute;
        }
    }

    @Test
    void historiqueEtConclusionSuiventLeursRegles() {
        Random r = new Random(1512L);
        for (int i = 0; i < 5_000; i++) {
            int n = r.nextInt(14);
            List<Long> minutes = new ArrayList<>();
            for (long m = 0; m < 200; m++) {
                minutes.add(m);
            }
            Collections.shuffle(minutes, r);
            List<Long> pris = new ArrayList<>(minutes.subList(0, n + 1));
            Collections.sort(pris);
            int posCreation = r.nextInt(n + 1);
            // chronologie coherente : rayon et reserve suivis pas a pas
            int rayon = r.nextInt(20) - 5, reserve = r.nextInt(15);
            int rayonCreation = 0, reserveCreation = 0;
            List<ExplicationSuggestionReserve.MouvementReserve> reserves = new ArrayList<>();
            List<ExplicationSuggestionReserve.MouvementRayon> rayons = new ArrayList<>();
            List<Ev> evs = new ArrayList<>();
            int totalVentes = 0;
            ExplicationSuggestionReserve.MouvementReserve dernierApresCreation = null;
            ExplicationSuggestionReserve.MouvementReserve baisseApresCreation = null;
            boolean mouvementApresCreation = false;
            for (int k = 0; k <= n; k++) {
                Ev e = new Ev(pris.get(k));
                Date date = new Date(T0 + e.minute * 60_000L);
                if (k == posCreation) {
                    e.creation = true;
                    rayonCreation = rayon;
                    reserveCreation = reserve;
                    evs.add(e);
                    continue;
                }
                int sorte = r.nextInt(6);
                if (sorte <= 1) { // vente
                    int q = 1 + r.nextInt(4);
                    e.ray = new ExplicationSuggestionReserve.MouvementRayon(date, r.nextBoolean() ? "02" : "12",
                            "VENTE", q, rayon, rayon - q, "", "V" + r.nextInt(3));
                    rayon -= q;
                    totalVentes += q;
                    rayons.add(e.ray);
                } else if (sorte == 2) { // ajustement rayon
                    int delta = r.nextInt(11) - 5;
                    e.ray = new ExplicationSuggestionReserve.MouvementRayon(date, delta < 0 ? "07" : "08", "AJUSTEMENT",
                            Math.abs(delta), rayon, rayon + delta, r.nextBoolean() ? "Correction stock" : "", "A");
                    rayon += delta;
                    rayons.add(e.ray);
                } else {
                    String type;
                    int q, nr = rayon, ns = reserve;
                    String origine = "";
                    if (sorte == 3 && reserve > 0) {
                        type = TMouvementReserve.TYPE_REASSORT;
                        q = 1 + r.nextInt(reserve);
                        nr += q;
                        ns -= q;
                    } else if (sorte == 3) {
                        type = TMouvementReserve.TYPE_ASSORT;
                        q = 1 + r.nextInt(5);
                        nr -= q;
                        ns += q;
                    } else {
                        type = TMouvementReserve.TYPE_AJUSTEMENT;
                        ns = r.nextInt(3) == 0 ? 0 : r.nextInt(12);
                        q = Math.abs(ns - reserve);
                        origine = r.nextBoolean() ? ClotureInventaireSql.ORIGINE_INVENTAIRE : "";
                    }
                    e.res = new ExplicationSuggestionReserve.MouvementReserve("M" + k, date, type, origine, q, rayon,
                            nr, reserve, ns, r.nextBoolean() ? "Mauvais Etat" : "", "R" + r.nextInt(3));
                    rayon = nr;
                    reserve = ns;
                    reserves.add(e.res);
                    if (k > posCreation) {
                        dernierApresCreation = e.res;
                        if (e.res.reserveApres < e.res.reserveAvant) {
                            baisseApresCreation = e.res;
                        }
                    }
                }
                if (k > posCreation) {
                    mouvementApresCreation = true;
                }
                evs.add(e);
            }
            ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
            l.categorie = TSuggestionReserve.CATEGORIE_RAYON;
            l.reference = "SR-RAY-T";
            l.creation = new Date(T0 + pris.get(posCreation) * 60_000L);
            l.createur = "C";
            l.rayon = rayonCreation;
            l.reserve = reserveCreation;
            l.objectif = 6;
            l.propose = Math.min(reserveCreation, Math.max(0, 6 - rayonCreation));
            l.retenue = r.nextInt(4) == 0 ? 0 : 1 + r.nextInt(8);
            l.etat = "PROPOSEE";
            l.rayonActuel = rayon;
            l.reserveActuel = reserve;
            String cas = "cas " + i;

            JSONObject h = ExplicationSuggestionReserve.historique(l, reserves, rayons);
            JSONArray lignes = h.getJSONArray("lignes");
            // une ligne par mouvement, ventes consecutives regroupees, creation une fois
            int attendues = 0;
            boolean venteAvant = false;
            for (Ev e : evs) {
                boolean vente = e.ray != null && e.ray.vente();
                if (!(vente && venteAvant)) {
                    attendues++;
                }
                venteAvant = vente;
            }
            assertEquals(attendues, lignes.length(), cas);
            int ventesLues = 0, creations = 0;
            Integer rayonPrec = null;
            for (int k = 0; k < lignes.length(); k++) {
                JSONObject li = lignes.getJSONObject(k);
                String quoi = li.getString("quoi");
                if ("VENTE".equals(li.getString("sorte"))) {
                    String nb = quoi.replaceAll("^Ventes? : (\\d+) bo.*$", "$1");
                    ventesLues += Integer.parseInt(nb);
                }
                if ("CREATION".equals(li.getString("sorte"))) {
                    creations++;
                    assertEquals(rayonCreation, li.getInt("rayon"), cas);
                    assertEquals(reserveCreation, li.getInt("reserve"), cas);
                }
                assertFalse(li.isNull("reserve"), cas + " reserve inconnue ligne " + k);
                if (!li.isNull("rayon")) {
                    rayonPrec = li.getInt("rayon");
                }
            }
            assertEquals(totalVentes, ventesLues, cas);
            assertEquals(1, creations, cas);
            // derniere ligne = etat final
            JSONObject der = lignes.getJSONObject(lignes.length() - 1);
            assertEquals(reserve, der.getInt("reserve"), cas);
            assertEquals(Integer.valueOf(rayon), rayonPrec, cas);
            // ordre chronologique : les dates (dd/MM/yyyy HH:mm) relues ne reculent jamais
            long prec = Long.MIN_VALUE;
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
            for (int k = 0; k < lignes.length(); k++) {
                String d = lignes.getJSONObject(k).getString("date").split(" → ")[0];
                try {
                    long t = f.parse(d).getTime();
                    assertTrue(t >= prec, cas + " ordre ligne " + k);
                    prec = t;
                } catch (java.text.ParseException ex) {
                    throw new AssertionError(d, ex);
                }
            }
            String c = h.getString("conclusion");
            int aEnvoyer = l.retenue;
            assertEquals(reserve <= 0 || aEnvoyer <= 0, c.contains("rien à envoyer"), cas + " : " + c);
            assertEquals(reserve > 0 && reserve < aEnvoyer, c.contains("ne contient plus que " + reserve + " "),
                    cas + " : " + c);
            assertFalse(c.contains("aucun réappro"), cas + " : affirmation non verifiee : " + c);
            assertEquals(!mouvementApresCreation, c.contains("Aucun mouvement depuis la création"), cas + " : " + c);
            if (baisseApresCreation != null) {
                assertTrue(
                        c.contains(new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(baisseApresCreation.date)),
                        cas + " : " + c);
            }
            // motif d'une ligne sans objet
            String motif = ExplicationSuggestionReserve.motifRienAEnvoyer(dernierApresCreation);
            assertTrue(motif.startsWith("Rien à envoyer : la réserve est à 0"), motif);
            assertTrue(motif.length() <= 255, motif);
            if (dernierApresCreation != null) {
                assertTrue(motif.contains(dernierApresCreation.login), motif);
            }
            // categorie RESERVE (rayon -> reserve) : une conclusion est toujours donnee
            l.categorie = TSuggestionReserve.CATEGORIE_RESERVE;
            String cr = ExplicationSuggestionReserve.historique(l, reserves, rayons).getString("conclusion");
            assertFalse(cr.trim().isEmpty(), cas + " RESERVE : conclusion vide");
            assertFalse(cr.contains("rien à envoyer") && reserve > 0 && rayon > l.objectif, cas + " : " + cr);
        }
    }

    @Test
    void quantiteSaisieALaMainNEstPasPresenteeCommeLeCalcul() {
        // rayon 0, reserve 5, objectif 6 : le calcul donnerait 5 ; l'utilisateur a retenu 3
        String[] d = ExplicationSuggestionReserve.declencheur(TSuggestionReserve.CATEGORIE_RAYON, 0, 5, 6, 3,
                new Date(T0), null, null);
        assertFalse(d[1].contains("le plus petit des deux"), d[1]);
        assertTrue(d[1].contains("3"), d[1]);
        String[] calc = ExplicationSuggestionReserve.declencheur(TSuggestionReserve.CATEGORIE_RAYON, 0, 5, 6, 5,
                new Date(T0), null, null);
        assertTrue(calc[1].contains("on propose 5 (le plus petit des deux)"), calc[1]);
    }

    @Test
    void traitementRayonVersReserveDansLeBonSens() {
        ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
        l.categorie = TSuggestionReserve.CATEGORIE_RESERVE;
        l.creation = new Date(T0);
        l.rayon = 25;
        l.reserve = 2;
        l.objectif = 20;
        l.propose = 5;
        l.retenue = 5;
        l.etat = "TRAITEE";
        l.deplacee = 5;
        l.mouvementTraitement = "MT";
        l.dateTraitement = new Date(T0 + 3_600_000L);
        List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
        res.add(new ExplicationSuggestionReserve.MouvementReserve("MT", new Date(T0 + 3_600_000L),
                TMouvementReserve.TYPE_ASSORT, "", 5, 25, 20, 2, 7, "", "u"));
        JSONArray lignes = ExplicationSuggestionReserve.historique(l, res, new ArrayList<>()).getJSONArray("lignes");
        String quoi = lignes.getJSONObject(lignes.length() - 1).getString("quoi");
        assertTrue(quoi.startsWith("Traitement de la suggestion"), quoi);
        assertTrue(quoi.contains("du rayon vers la réserve"), quoi);
        assertFalse(quoi.contains("de la réserve vers le rayon"), quoi);
    }

    @Test
    void retenueAZeroNEstPasRemplaceeParLaProposition() {
        ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
        l.categorie = TSuggestionReserve.CATEGORIE_RAYON;
        l.creation = new Date(T0);
        l.rayon = 0;
        l.reserve = 8;
        l.objectif = 6;
        l.propose = 6;
        l.retenue = 0;
        l.etat = "MODIFIEE";
        l.rayonActuel = 0;
        l.reserveActuel = 5;
        String c = ExplicationSuggestionReserve.historique(l, new ArrayList<>(), new ArrayList<>())
                .getString("conclusion");
        assertFalse(c.contains("ne contient plus que"), c);
        assertTrue(c.contains("retenue est 0"), c);
    }

    @Test
    void ventesApresUnReapproNeDisentPasAucunReappro() {
        ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
        l.categorie = TSuggestionReserve.CATEGORIE_RAYON;
        l.creation = new Date(T0 + 60 * 60_000L);
        l.rayon = -5;
        l.reserve = 9;
        l.objectif = 6;
        l.propose = 9;
        l.retenue = 9;
        l.etat = "PROPOSEE";
        List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
        res.add(new ExplicationSuggestionReserve.MouvementReserve("R", new Date(T0), TMouvementReserve.TYPE_REASSORT,
                "", 2, -2, 0, 11, 9, "", "u"));
        List<ExplicationSuggestionReserve.MouvementRayon> ray = new ArrayList<>();
        ray.add(new ExplicationSuggestionReserve.MouvementRayon(new Date(T0 + 20 * 60_000L), "02", "VENTE", 5, 0, -5,
                "", "u"));
        String c = ExplicationSuggestionReserve.historique(l, res, ray).getString("conclusion");
        assertTrue(c.contains("-5"), c);
        assertFalse(c.contains("aucun réappro"), c);
    }

    private static ExplicationSuggestionReserve.Ligne ligneRayon() {
        ExplicationSuggestionReserve.Ligne l = new ExplicationSuggestionReserve.Ligne();
        l.categorie = TSuggestionReserve.CATEGORIE_RAYON;
        l.reference = "SR-RAY-T";
        l.creation = new Date(T0);
        l.createur = "C";
        l.rayon = 0;
        l.reserve = 4;
        l.objectif = 6;
        l.propose = 4;
        l.retenue = 4;
        l.etat = "PROPOSEE";
        return l;
    }

    private static List<String> quoi(JSONObject h) {
        List<String> q = new ArrayList<>();
        JSONArray a = h.getJSONArray("lignes");
        for (int i = 0; i < a.length(); i++) {
            q.add(a.getJSONObject(i).getString("quoi") + " | " + a.getJSONObject(i).getString("operateur"));
        }
        return q;
    }

    @Test
    void toutesLesTentativesDeTraitementApparaissent() {
        ExplicationSuggestionReserve.Ligne l = ligneRayon();
        l.etat = "TRAITEE";
        l.deplacee = 4;
        l.mouvementTraitement = "MT";
        l.dateTraitement = new Date(T0 + 7_200_000L);
        l.tentatives.add(new ExplicationSuggestionReserve.Tentative(new Date(T0 + 3_600_000L), "A", "ECHEC",
                ExplicationSuggestionReserve.CODE_RIEN_A_ENVOYER, "Rien à envoyer : la réserve est à 0", 0, null));
        l.tentatives.add(new ExplicationSuggestionReserve.Tentative(new Date(T0 + 5_400_000L), "B", "ECHEC",
                "STOCK_RESERVE_INSUFFISANT", "Stock reserve insuffisant (2 disponible).", 0, null));
        l.tentatives.add(new ExplicationSuggestionReserve.Tentative(new Date(T0 + 7_200_000L), "C", "TRAITEE", null,
                null, 4, "MT"));
        List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
        res.add(new ExplicationSuggestionReserve.MouvementReserve("MT", new Date(T0 + 7_200_000L),
                TMouvementReserve.TYPE_REASSORT, "", 4, 0, 4, 4, 0, "", "C"));
        List<String> q = quoi(ExplicationSuggestionReserve.historique(l, res, new ArrayList<>()));
        assertEquals(4, q.size(), q.toString());
        assertTrue(q.get(1).startsWith("Traitement de la suggestion : sans objet") && q.get(1).endsWith("| A"),
                q.toString());
        assertTrue(q.get(2).startsWith("Traitement de la suggestion : échec") && q.get(2).endsWith("| B"),
                q.toString());
        assertTrue(q.get(3).startsWith("Traitement de la suggestion : 4 boîtes de la réserve vers le rayon")
                && q.get(3).endsWith("| C"), q.toString());
    }

    @Test
    void memeSecondeOrdonneeParLaContinuiteDesStocks() {
        // a la meme seconde : une vente (rayon 1 -> 0) puis un reappro rayon (0 -> 4) ; lus dans l'autre ordre
        Random r = new Random(7);
        for (int i = 0; i < 2_000; i++) {
            ExplicationSuggestionReserve.Ligne l = ligneRayon();
            l.creation = new Date(T0 + 600_000L);
            l.rayon = 4;
            l.reserve = 0;
            Date t = new Date(T0 + 60_000L);
            int v = 1 + r.nextInt(5), q = v + 1 + r.nextInt(8); // v = q : les deux ordres laissent les memes stocks
                                                                // (ambigu)
            List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
            res.add(new ExplicationSuggestionReserve.MouvementReserve("R", t, TMouvementReserve.TYPE_REASSORT, "", q, 0,
                    q, q, 0, "", "u"));
            List<ExplicationSuggestionReserve.MouvementRayon> ray = new ArrayList<>();
            ray.add(new ExplicationSuggestionReserve.MouvementRayon(t, "02", "VENTE", v, v, 0, "", "u"));
            l.rayon = q;
            JSONArray a = ExplicationSuggestionReserve.historique(l, res, ray).getJSONArray("lignes");
            assertEquals("VENTE", a.getJSONObject(0).getString("sorte"), a.toString());
            assertEquals(0, a.getJSONObject(0).getInt("rayon"), a.toString());
            assertEquals(q, a.getJSONObject(1).getInt("rayon"), a.toString());
            assertEquals("CREATION", a.getJSONObject(2).getString("sorte"), a.toString());
        }
    }

    @Test
    void memeSecondeRetrouveLaChaineEntiere() {
        // rayon 5 a la creation precedente ; a la meme seconde, lus : 5 -> 3 (vente), 5 -> 7 (reappro), 7 -> 5 (vente)
        // seul ordre continu : 5 -> 7 -> 5 -> 3
        ExplicationSuggestionReserve.Ligne l = ligneRayon();
        l.creation = new Date(T0 + 600_000L);
        l.rayon = 3;
        l.reserve = 0;
        Date t = new Date(T0 + 60_000L);
        List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
        res.add(new ExplicationSuggestionReserve.MouvementReserve("A", new Date(T0), TMouvementReserve.TYPE_ASSORT, "",
                1, 6, 5, 1, 2, "", "u"));
        List<ExplicationSuggestionReserve.MouvementRayon> ray = new ArrayList<>();
        ray.add(new ExplicationSuggestionReserve.MouvementRayon(t, "02", "VENTE", 2, 5, 3, "", "u"));
        ray.add(new ExplicationSuggestionReserve.MouvementRayon(t, "08", "AJUSTEMENT", 2, 5, 7, "", "w"));
        ray.add(new ExplicationSuggestionReserve.MouvementRayon(t, "02", "VENTE", 2, 7, 5, "", "v"));
        l.reserve = 2;
        JSONArray a = ExplicationSuggestionReserve.historique(l, res, ray).getJSONArray("lignes");
        // A (5), ajustement (7), ventes regroupees (7 -> 5 -> 3 : rayon final 3), creation
        assertEquals("RAYON", a.getJSONObject(1).getString("sorte"), a.toString());
        assertEquals(7, a.getJSONObject(1).getInt("rayon"), a.toString());
        assertEquals("VENTE", a.getJSONObject(2).getString("sorte"), a.toString());
        assertEquals(3, a.getJSONObject(2).getInt("rayon"), a.toString());
        assertEquals("CREATION", a.getJSONObject(3).getString("sorte"), a.toString());
    }

    @Test
    void coupureCommuneQuandUnVolumeEstBorne() {
        // reserve tronquee : ses mouvements affiches commencent a T0+100 min ; les ventes plus anciennes ne sont pas
        // affichees (leur reserve serait inconnue) et sont comptees comme masquees
        List<ExplicationSuggestionReserve.MouvementReserve> res = new ArrayList<>();
        for (int i = 100; i < 110; i++) {
            res.add(new ExplicationSuggestionReserve.MouvementReserve("M" + i, new Date(T0 + i * 60_000L),
                    TMouvementReserve.TYPE_AJUSTEMENT, "", 1, 0, 0, i, i + 1, "", "u"));
        }
        List<ExplicationSuggestionReserve.MouvementRayon> ray = new ArrayList<>();
        for (int i = 90; i < 120; i++) {
            ray.add(new ExplicationSuggestionReserve.MouvementRayon(new Date(T0 + i * 60_000L), "02", "VENTE", 1, 0, -1,
                    "", "u"));
        }
        int retires = ExplicationSuggestionReserve.coupureCommune(res, true, ray, false);
        assertEquals(12, retires, "ventes de 90 a 100 comprise, et la reserve a la date de coupure");
        assertEquals(19, ray.size());
        assertEquals(9, res.size(), "le mouvement de reserve a la date de coupure part aussi");
        for (ExplicationSuggestionReserve.MouvementRayon m : ray) {
            assertTrue(m.date.getTime() > T0 + 100 * 60_000L);
        }
        // rien de tronque : rien ne bouge
        List<ExplicationSuggestionReserve.MouvementRayon> ray2 = new ArrayList<>(ray);
        assertEquals(0, ExplicationSuggestionReserve.coupureCommune(res, false, ray2, false));
        assertEquals(ray.size(), ray2.size());
    }

    @Test
    void volumeBorneSignaleLesMouvementsNonAffiches() {
        ExplicationSuggestionReserve.Ligne l = ligneRayon();
        l.masques = 1234;
        JSONObject h = ExplicationSuggestionReserve.historique(l, new ArrayList<>(), new ArrayList<>());
        JSONObject premiere = h.getJSONArray("lignes").getJSONObject(0);
        assertEquals("MASQUES", premiere.getString("sorte"));
        assertTrue(premiere.getString("quoi").contains("1234 mouvement(s) plus ancien(s) non affiché(s)"),
                premiere.toString());
        assertEquals(1234, h.getInt("masques"));
        assertEquals("CREATION", h.getJSONArray("lignes").getJSONObject(1).getString("sorte"));
    }

    @Test
    void motifRienAEnvoyerTronqueA255() {
        String longMotif = new String(new char[400]).replace('\0', 'x');
        ExplicationSuggestionReserve.MouvementReserve m = new ExplicationSuggestionReserve.MouvementReserve("m",
                new Date(T0), TMouvementReserve.TYPE_AJUSTEMENT, "", 9, 0, 0, 9, 0, longMotif, "e2e");
        String s = ExplicationSuggestionReserve.motifRienAEnvoyer(m);
        assertTrue(s.length() <= 255, String.valueOf(s.length()));
        assertTrue(s.startsWith("Rien à envoyer : la réserve est à 0 depuis le "), s);
        assertTrue(s.endsWith(", e2e)."), "le login doit rester lisible : " + s);
    }
}
