package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee depuis la saisie d'inventaire. Regles
 * verifiees sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>saisie : meme calcul que le menu MAJ rapides (rayon OU reserve saisi, l'autre deduit, total machine inchange,
 * jamais negatif) ; stock de depart de la ligne = rayon apres MAJ ; ecart reserve = reserve comptee - reserve deduite
 * ;</li>
 * <li>cloture : rayon apres + reserve apres = total machine + ecart reserve + ecart rayon ; la MAJ seule ne change pas
 * le total ; reserve finale = reserve comptee si elle est saisie ; rien de negatif ; aucune MAJ et aucune reserve
 * comptee : rien ne bouge.</li>
 * </ul>
 */
class MajReserveInventaireCoherenceTest {

    @Test
    void exempleDuCahierDesCharges() {
        MajReserveInventaire.Saisie s = MajReserveInventaire.saisir(10, 20, 16, null, 11);
        assertNull(s.refus);
        assertEquals(6, s.quantite);
        assertEquals(16, s.rayonApres);
        assertEquals(14, s.reserveDeduite);
        assertEquals(Integer.valueOf(-3), s.ecartReserve);
        MajReserveInventaire.Cloture c = MajReserveInventaire.cloturer(10, 20, 6, 11, 16, 16);
        assertNull(c.refus);
        assertEquals(16, c.rayonApresMaj);
        assertEquals(14, c.reserveApresMaj);
        assertEquals(0, c.ecartRayon);
        assertEquals(-3, c.ecartReserve);
        assertEquals(16, c.rayonFinal);
        assertEquals(11, c.reserveFinale);
        assertEquals(27, c.rayonFinal + c.reserveFinale);
    }

    @Test
    void saisieCommeLeMenuSurDesMilliersDeCas() {
        Random r = new Random(1312L);
        int acceptees = 0, refusees = 0, seuleReserve = 0;
        for (int i = 0; i < 20000; i++) {
            int base = r.nextInt(5) == 0 ? 0 : r.nextInt(60);
            int reserve = r.nextInt(5) == 0 ? 0 : r.nextInt(60);
            int total = base + reserve;
            Integer rayonCible = null, reserveCible = null;
            switch (r.nextInt(4)) {
            case 0:
                rayonCible = r.nextInt(total + 10) - 3;
                break;
            case 1:
                reserveCible = r.nextInt(total + 10) - 3;
                break;
            case 2:
                break;
            default:
                rayonCible = base;
            }
            Integer compte = r.nextBoolean() ? null : r.nextInt(70) - 2;
            MajReserveInventaire.Saisie s = MajReserveInventaire.saisir(base, reserve, rayonCible, reserveCible,
                    compte);
            boolean cibleValide = rayonCible != null ? rayonCible >= 0 && rayonCible <= total
                    : reserveCible == null || (reserveCible >= 0 && reserveCible <= total);
            boolean rienASaisir = rayonCible == null && reserveCible == null && compte == null;
            if (!cibleValide || (compte != null && compte < 0) || rienASaisir) {
                assertNotNull(s.refus, "cas " + i);
                refusees++;
                continue;
            }
            assertNull(s.refus, "cas " + i + " : " + s.refus);
            acceptees++;
            /* total machine inchange par la MAJ, rien de negatif */
            assertEquals(total, s.rayonApres + s.reserveDeduite, "cas " + i);
            assertTrue(s.rayonApres >= 0 && s.reserveDeduite >= 0, "cas " + i);
            assertEquals(s.rayonApres - base, s.quantite, "cas " + i);
            if (rayonCible != null) {
                assertEquals(rayonCible.intValue(), s.rayonApres);
            } else if (reserveCible != null) {
                assertEquals(reserveCible.intValue(), s.reserveDeduite);
            } else {
                assertEquals(0, s.quantite);
                seuleReserve++;
            }
            /* meme resultat que le menu MAJ rapides quand il y a un mouvement */
            if (s.quantite != 0) {
                MajRapideReserve.Resultat m = MajRapideReserve.calculer(base, reserve, base, reserve, rayonCible,
                        reserveCible);
                assertTrue(m.accepte());
                assertEquals(m.rayonApres, s.rayonApres);
                assertEquals(m.reserveApres, s.reserveDeduite);
                assertEquals(m.versRayon ? m.quantite : -m.quantite, s.quantite);
            }
            if (compte == null) {
                assertNull(s.ecartReserve);
            } else {
                assertEquals(Integer.valueOf(compte - s.reserveDeduite), s.ecartReserve);
            }
        }
        assertTrue(acceptees > 5000 && refusees > 1000 && seuleReserve > 500,
                acceptees + " / " + refusees + " / " + seuleReserve);
    }

    @Test
    void clotureSurDesMilliersDeCas() {
        Random r = new Random(1313L);
        int ventes = 0, recomptes = 0, refus = 0, sansRien = 0;
        for (int i = 0; i < 20000; i++) {
            int base = r.nextInt(50);
            int reserve = r.nextInt(50);
            int quantite = r.nextInt(4) == 0 ? 0 : r.nextInt(base + reserve + 1) - base;
            int depart = base + quantite;
            /* vente pendant l'inventaire : le rayon machine baisse */
            int vendu = r.nextInt(3) == 0 ? r.nextInt(base + 1) : 0;
            int rayonMachine = base - vendu;
            /* autre transfert pendant l'inventaire : la reserve machine bouge */
            int reserveMachine = r.nextInt(6) == 0 ? r.nextInt(50) : reserve;
            int compte = r.nextBoolean() ? depart : r.nextInt(60);
            Integer reserveComptee = r.nextBoolean() ? null : r.nextInt(55);
            MajReserveInventaire.Cloture c = MajReserveInventaire.cloturer(rayonMachine, reserveMachine, quantite,
                    reserveComptee, compte, depart);
            boolean reserveNegative = reserveMachine - quantite < 0;
            boolean rayonNegatif = compte == depart && rayonMachine + quantite < 0;
            if (reserveNegative || rayonNegatif) {
                assertNotNull(c.refus, "cas " + i);
                refus++;
                continue;
            }
            assertNull(c.refus, "cas " + i + " : " + c.refus);
            /* la MAJ seule : total inchange */
            assertEquals(rayonMachine + reserveMachine, c.rayonApresMaj + c.reserveApresMaj, "cas " + i);
            assertEquals(rayonMachine + quantite, c.rayonApresMaj);
            /* bilan : apres = machine + ecarts */
            assertEquals(rayonMachine + reserveMachine + c.ecartReserve + c.ecartRayon, c.rayonFinal + c.reserveFinale,
                    "cas " + i);
            assertEquals(c.rayonFinal - c.rayonApresMaj, c.ecartRayon);
            assertEquals(c.reserveFinale - c.reserveApresMaj, c.ecartReserve);
            assertTrue(c.rayonFinal >= 0 && c.reserveFinale >= 0, "cas " + i);
            /* rayon : quantite comptee si elle differe du depart (regle de la cloture), sinon rayon apres MAJ */
            if (compte != depart) {
                assertEquals(compte, c.rayonFinal);
                recomptes++;
            } else {
                assertEquals(c.rayonApresMaj, c.rayonFinal);
            }
            if (reserveComptee == null) {
                assertEquals(0, c.ecartReserve);
                assertEquals(c.reserveApresMaj, c.reserveFinale);
            } else {
                assertEquals(reserveComptee.intValue(), c.reserveFinale);
            }
            if (vendu > 0) {
                ventes++;
            }
            if (quantite == 0 && reserveComptee == null && compte == depart) {
                assertEquals(rayonMachine, c.rayonFinal);
                assertEquals(reserveMachine, c.reserveFinale);
                sansRien++;
            }
        }
        assertTrue(ventes > 2000 && recomptes > 4000 && refus > 50 && sansRien > 200,
                ventes + " / " + recomptes + " / " + refus + " / " + sansRien);
    }

    @Test
    void libelleDeLaLigne() {
        assertEquals("MAJ : 16 / 14 · réserve comptée 11 (−3)", MajReserveInventaire.libelle(6, 16, 14, 11));
        assertEquals("MAJ : 4 / 26", MajReserveInventaire.libelle(-6, 4, 26, null));
        assertEquals("Réserve comptée 22 (+2)", MajReserveInventaire.libelle(0, 10, 20, 22));
        assertEquals("Réserve comptée 20 (0)", MajReserveInventaire.libelle(0, 10, 20, 20));
        assertFalse(MajReserveInventaire.libelle(0, 10, 20, null).length() > 0);
    }

    /**
     * Liste des ecarts imprimee : colonnes « Écart réserve » seulement si une ligne en a un ; une ligne sans ecart de
     * rayon mais avec un ecart de reserve est retenue ; total ecart reserve = somme des lignes ; valeur = ecart x prix
     * d'achat ; filtres manquant / surplus suivant le signe de l'un ou l'autre ecart.
     */
    @Test
    void listeDesEcartsAvecEcartDeReserve() {
        Random r = new Random(1314L);
        for (int essai = 0; essai < 300; essai++) {
            java.util.List<EcartsInventaire.Ligne> lignes = new java.util.ArrayList<>();
            int n = 1 + r.nextInt(30);
            int sommeReserve = 0, retenues = 0;
            long valeur = 0;
            boolean avec = false;
            for (int i = 0; i < n; i++) {
                int machine = r.nextInt(40), compte = r.nextInt(3) == 0 ? machine : r.nextInt(40);
                long pa = 50 + r.nextInt(5000);
                EcartsInventaire.Ligne l = new EcartsInventaire.Ligne("Z" + r.nextInt(3), "C" + i, "P" + i, pa * 2, pa,
                        machine, compte, r.nextInt(20));
                Integer er = r.nextInt(3) == 0 ? null : r.nextInt(9) - 4;
                l.avecEcartReserve(er);
                lignes.add(l);
                boolean retenue = compte != machine || (er != null && er != 0);
                assertEquals(retenue, EcartsInventaire.retenue(l, null), "essai " + essai);
                if (retenue) {
                    retenues++;
                    sommeReserve += er == null ? 0 : er;
                    valeur += pa * (er == null ? 0 : er);
                }
                avec |= er != null && er != 0;
                if ("manquant".length() > 0) {
                    assertEquals(compte < machine || (er != null && er < 0), EcartsInventaire.retenue(l, "manquant"));
                    assertEquals(compte > machine || (er != null && er > 0), EcartsInventaire.retenue(l, "surplus"));
                }
            }
            java.util.List<rest.report.pdf.TableauPdf.Section> sections = EcartsInventaire.sections(lignes, null, true,
                    false);
            rest.report.pdf.TableauPdf.Section total = sections.get(sections.size() - 1);
            int lignesImprimees = 0;
            for (int i = 0; i < sections.size() - 1; i++) {
                rest.report.pdf.TableauPdf.Section s = sections.get(i);
                assertEquals(avec, java.util.Arrays.asList(s.entetes).contains("Écart réserve"));
                assertEquals(s.entetes.length, s.largeurs.length);
                for (String[] l : s.lignes) {
                    assertEquals(s.entetes.length, l.length);
                }
                lignesImprimees += s.lignes.size() - 1;
            }
            assertEquals(retenues, lignesImprimees, "essai " + essai);
            assertEquals(String.valueOf(retenues), total.lignes.get(0)[0]);
            if (avec) {
                assertEquals(8, total.lignes.get(0).length);
                assertEquals(String.valueOf(sommeReserve), total.lignes.get(0)[6]);
                assertEquals(EcartsInventaire.nombre(valeur), total.lignes.get(0)[7]);
            } else {
                assertEquals(6, total.lignes.get(0).length);
            }
        }
    }

    /** Rapport des MAJ : une ligne par MAJ, total des transferts vers le rayon et vers la reserve, ecart cumule. */
    @Test
    void rapportDesMaj() {
        Random r = new Random(1315L);
        for (int essai = 0; essai < 500; essai++) {
            java.util.List<MajReserveInventaire.LigneRapport> l = new java.util.ArrayList<>();
            int versRayon = 0, versReserve = 0, ecart = 0;
            int n = r.nextInt(20);
            for (int i = 0; i < n; i++) {
                int ra = r.nextInt(30), re = r.nextInt(30);
                int q = r.nextInt(ra + re + 1) - ra;
                Integer rc = r.nextBoolean() ? null : r.nextInt(40);
                Integer e = rc == null ? null : rc - (re - q);
                l.add(new MajReserveInventaire.LigneRapport("C" + i, "P" + i, ra, re, ra + q, re - q, rc, e, "u",
                        "13/12/2026 10:00"));
                if (q > 0) {
                    versRayon += q;
                } else {
                    versReserve -= q;
                }
                ecart += e == null ? 0 : e;
            }
            java.util.List<rest.report.pdf.TableauPdf.Section> s = MajReserveInventaire.sectionsRapport(l);
            assertEquals(n, s.get(0).lignes.size());
            String[] t = s.get(1).lignes.get(0);
            assertEquals(String.valueOf(n), t[0]);
            assertEquals(String.valueOf(versRayon), t[1]);
            assertEquals(String.valueOf(versReserve), t[2]);
            assertEquals(ecart > 0 ? "+" + ecart : String.valueOf(ecart), t[3]);
            for (int i = 0; i < n; i++) {
                String[] x = s.get(0).lignes.get(i);
                assertEquals(Integer.parseInt(x[2]) + Integer.parseInt(x[3]),
                        Integer.parseInt(x[4]) + Integer.parseInt(x[5]), "total inchange par la MAJ");
            }
        }
    }

    /** contre-verification du 13/12 : le message de refus de cloture est affiche en HTML, le produit y est echappe */
    @Test
    void produitEchappeDansLeMessageDeRefus() {
        String p = ClotureMajReserve.produit("123", "<img src=x onerror=alert(1)> SIROP \"A\" & 'B'");
        org.junit.jupiter.api.Assertions
                .assertFalse(p.contains("<") || p.contains(">") || p.contains("\"") || p.contains("'"), p);
        org.junit.jupiter.api.Assertions
                .assertEquals("123 &lt;img src=x onerror=alert(1)&gt; SIROP &quot;A&quot; &amp; &#39;B&#39;", p);
        org.junit.jupiter.api.Assertions.assertEquals("PARACETAMOL", ClotureMajReserve.produit(null, "PARACETAMOL"));
    }
}
