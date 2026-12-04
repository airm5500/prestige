package rest.service.impl.grossiste;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import rest.service.impl.grossiste.BasculeGrossiste.Decision;
import rest.service.impl.grossiste.BasculeGrossiste.Fiche;
import rest.service.impl.grossiste.BasculeGrossiste.Issue;
import rest.service.impl.grossiste.BasculeGrossiste.Produit;

/**
 * Plan du 03/12, point 5 : coherence de la bascule du grossiste principal. Des milliers de catalogues tires au hasard
 * (graine fixe) : produits actifs ou non, deja chez le grossiste vise ou non, avec ou sans fiche chez lui (active,
 * desactivee, sans code), CIP en double, produits detail, demandes avec doublons et identifiants inconnus. Les
 * decisions sont appliquees a une copie du catalogue comme le service les ecrit, puis les regles sont verifiees.
 */
class BasculeGrossisteCoherenceTest {

    private static final long GRAINE = 20261203L;
    private static final int TIRAGES = 4000;
    private static final String[] GROSSISTES = { "LABOREX", "UBIPHARM", "DPCI", "TEDIS" };
    private static final String[] STATUTS_FICHE = { "enable", "enable", "enable", "disable", "delete" };

    /** Etat simule de la base : produit, et ses lignes t_famille_grossiste. */
    private static final class Ligne {
        final String id;
        final String familleId;
        final String grossisteId;
        String code;
        String statut;

        Ligne(String id, String familleId, String grossisteId, String code, String statut) {
            this.id = id;
            this.familleId = familleId;
            this.grossisteId = grossisteId;
            this.code = code;
            this.statut = statut;
        }

        String empreinte() {
            return id + "|" + familleId + "|" + grossisteId + "|" + code + "|" + statut;
        }
    }

    private static final class Base {
        final Map<String, String> statut = new LinkedHashMap<>();
        final Map<String, String> grossiste = new LinkedHashMap<>();
        final Map<String, String> cip = new LinkedHashMap<>();
        final Map<String, String> parent = new HashMap<>();
        final List<Ligne> lignes = new ArrayList<>();

        String empreinte(String id) {
            StringBuilder s = new StringBuilder(statut.get(id) + "|" + grossiste.get(id) + "|" + cip.get(id));
            lignes.stream().filter(l -> l.familleId.equals(id)).forEach(l -> s.append(';').append(l.empreinte()));
            return s.toString();
        }
    }

    private static Base tirer(Random r) {
        Base b = new Base();
        int n = 1 + r.nextInt(25);
        List<String> parents = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String id = "P" + i;
            b.statut.put(id, r.nextInt(10) == 0 ? "disable" : "enable");
            b.grossiste.put(id, r.nextInt(12) == 0 ? null : GROSSISTES[r.nextInt(GROSSISTES.length)]);
            /* CIP en double (1 cas sur 6) ou vide (1 sur 30) */
            b.cip.put(id, r.nextInt(30) == 0 ? "" : r.nextInt(6) == 0 ? "34009" + r.nextInt(4) : "3400" + (1000 + i));
            parents.add(id);
            if (r.nextInt(6) == 0) {
                String d = id + "D";
                b.statut.put(d, r.nextInt(8) == 0 ? "disable" : "enable");
                b.grossiste.put(d, b.grossiste.get(id));
                b.cip.put(d, b.cip.get(id) + "D");
                b.parent.put(d, id);
            }
        }
        int k = 0;
        for (String id : b.statut.keySet()) {
            for (String g : GROSSISTES) {
                int t = r.nextInt(10);
                if (t < 4 || (g.equals(b.grossiste.get(id)) && t < 7)) {
                    String code = r.nextInt(15) == 0 ? "" : r.nextInt(5) == 0 ? "C" + r.nextInt(6) : b.cip.get(id);
                    b.lignes.add(new Ligne("L" + (k++), id, g, code, STATUTS_FICHE[r.nextInt(STATUTS_FICHE.length)]));
                    if (r.nextInt(12) == 0) {
                        /* deux lignes pour le meme couple */
                        b.lignes.add(new Ligne("L" + (k++), id, g, b.cip.get(id), "disable"));
                    }
                }
            }
        }
        return b;
    }

    /** Lecture comme le service : produits demandes (et leurs details actifs), fiches et codes chez la cible. */
    private static List<Decision> decider(Base b, List<String> demandes, String cible) {
        Map<String, Produit> produits = new HashMap<>();
        for (String id : demandes) {
            if (b.statut.containsKey(id) && !produits.containsKey(id)) {
                produits.put(id, new Produit(id, b.cip.get(id), "N" + id, b.statut.get(id), b.grossiste.get(id)));
            }
        }
        for (Map.Entry<String, String> e : b.parent.entrySet()) {
            Produit p = produits.get(e.getValue());
            if (p != null && "enable".equals(b.statut.get(e.getKey()))) {
                p.details.add(new Produit(e.getKey(), b.cip.get(e.getKey()), "N" + e.getKey(), b.statut.get(e.getKey()),
                        b.grossiste.get(e.getKey())));
            }
        }
        Map<String, Fiche> fiches = new HashMap<>();
        b.lignes.stream().filter(l -> l.grossisteId.equals(cible) && "enable".equals(l.statut))
                .forEach(l -> fiches.putIfAbsent(l.familleId, new Fiche(l.id, l.familleId, l.code, l.statut)));
        b.lignes.stream().filter(l -> l.grossisteId.equals(cible))
                .forEach(l -> fiches.putIfAbsent(l.familleId, new Fiche(l.id, l.familleId, l.code, l.statut)));
        Map<String, Map<String, String>> codes = new HashMap<>();
        b.lignes.stream()
                .filter(l -> l.grossisteId.equals(cible) && "enable".equals(l.statut)
                        && "enable".equals(b.statut.get(l.familleId)) && l.code != null)
                .forEach(l -> codes.computeIfAbsent(l.code.trim(), x -> new LinkedHashMap<>()).put(l.familleId,
                        b.cip.get(l.familleId)));
        return BasculeGrossiste.decider(demandes, produits, cible, fiches, codes, cible);
    }

    /** Ecriture comme le service. */
    private static void appliquer(Base b, List<Decision> decisions, String cible) {
        int k = 0;
        for (Decision d : decisions) {
            if (!d.change()) {
                continue;
            }
            List<Decision> toutes = new ArrayList<>();
            toutes.add(d);
            toutes.addAll(d.details);
            for (Decision x : toutes) {
                if (x.issue == Issue.FICHE_CREEE) {
                    b.lignes.add(new Ligne("N" + (k++), x.id, cible, x.code, "enable"));
                } else if (x.issue == Issue.FICHE_REACTIVEE) {
                    Ligne l = b.lignes.stream().filter(y -> y.id.equals(x.fiche.id)).findFirst().get();
                    l.statut = "enable";
                    l.code = x.code;
                }
                b.grossiste.put(x.id, cible);
            }
        }
    }

    /** Paires de produits actifs differents (hors parent / detail) partageant un code actif chez le grossiste. */
    private static Set<String> conflits(Base b, String cible) {
        Map<String, Set<String>> parCode = new HashMap<>();
        b.lignes.stream()
                .filter(l -> l.grossisteId.equals(cible) && "enable".equals(l.statut)
                        && "enable".equals(b.statut.get(l.familleId)) && l.code != null && !l.code.trim().isEmpty())
                .forEach(l -> parCode.computeIfAbsent(l.code.trim(), x -> new HashSet<>())
                        .add(b.parent.getOrDefault(l.familleId, l.familleId)));
        Set<String> c = new HashSet<>();
        parCode.forEach((code, f) -> {
            if (f.size() > 1) {
                c.add(code + "=" + new java.util.TreeSet<>(f));
            }
        });
        return c;
    }

    @Test
    void lesReglesTiennentSurDesMilliersDeCatalogues() {
        Random r = new Random(GRAINE);
        int succes = 0, echecs = 0, ignores = 0, creees = 0, reactivees = 0, details = 0, codePris = 0;
        for (int t = 0; t < TIRAGES; t++) {
            Base b = tirer(r);
            String cible = GROSSISTES[r.nextInt(GROSSISTES.length)];
            List<String> ids = new ArrayList<>(b.statut.keySet());
            List<String> demandes = new ArrayList<>();
            for (String id : ids) {
                if (!id.endsWith("D") && r.nextInt(3) != 0) {
                    demandes.add(id);
                }
            }
            if (r.nextBoolean() && !demandes.isEmpty()) {
                demandes.add(demandes.get(r.nextInt(demandes.size()))); // doublon
            }
            if (r.nextInt(5) == 0) {
                demandes.add("INCONNU" + t);
            }
            Map<String, String> avant = new HashMap<>();
            ids.forEach(id -> avant.put(id, b.empreinte(id)));
            Set<String> conflitsAvant = conflits(b, cible);

            List<Decision> decisions = decider(b, demandes, cible);
            List<String> distincts = new ArrayList<>(new LinkedHashSet<>(demandes));

            /* une decision par produit demande, dans l'ordre, sans doublon */
            assertEquals(distincts.size(), decisions.size(), "tirage " + t);
            for (int i = 0; i < distincts.size(); i++) {
                assertEquals(distincts.get(i), decisions.get(i).id, "tirage " + t);
            }
            BasculeGrossiste.Bilan bilan = BasculeGrossiste.bilan(decisions);
            assertEquals(bilan.demandes, bilan.succes + bilan.echecs + bilan.ignores, "tirage " + t);

            Map<String, String> grossisteAvant = new HashMap<>(b.grossiste);
            appliquer(b, decisions, cible);

            Set<String> touches = new HashSet<>();
            for (Decision d : decisions) {
                String id = d.id;
                if (!b.statut.containsKey(id)) {
                    assertEquals(Issue.INTROUVABLE, d.issue, "tirage " + t);
                    continue;
                }
                if (!"enable".equals(b.statut.get(id))) {
                    assertEquals(Issue.INACTIF, d.issue, "tirage " + t);
                } else if (cible.equals(grossisteAvant.get(id))) {
                    assertEquals(Issue.DEJA, d.issue, "tirage " + t);
                }
                if (d.issue.echec()) {
                    assertNotNull(d.motif, "tirage " + t);
                    assertFalse(d.motif.isEmpty(), "tirage " + t);
                }
                if (!d.change()) {
                    assertTrue(d.details.isEmpty(), "tirage " + t);
                    continue;
                }
                assertNull(d.motif, "tirage " + t);
                List<String> famille = new ArrayList<>();
                famille.add(id);
                d.details.forEach(x -> famille.add(x.id));
                /* tous les details actifs du parent suivent */
                long detailsActifs = b.parent.entrySet().stream()
                        .filter(e -> e.getValue().equals(id) && "enable".equals(b.statut.get(e.getKey()))).count();
                assertEquals(detailsActifs, d.details.size(), "tirage " + t);
                for (String f : famille) {
                    touches.add(f);
                    assertEquals(cible, b.grossiste.get(f), "tirage " + t);
                    /* une fiche active chez le nouveau grossiste, avec un code */
                    List<Ligne> actives = new ArrayList<>();
                    b.lignes.stream().filter(
                            l -> l.familleId.equals(f) && l.grossisteId.equals(cible) && "enable".equals(l.statut))
                            .forEach(actives::add);
                    assertFalse(actives.isEmpty(), "tirage " + t + " produit " + f);
                    assertTrue(actives.stream().anyMatch(l -> l.code != null && !l.code.trim().isEmpty()),
                            "tirage " + t);
                }
                if (d.issue == Issue.FICHE_CREEE) {
                    assertEquals(b.cip.get(id).trim(), d.code, "meme code que le produit, tirage " + t);
                }
            }
            /* rien d'autre n'a bouge : produits non demandes, echecs, ignores, details des echecs */
            for (String id : ids) {
                if (!touches.contains(id)) {
                    assertEquals(avant.get(id), b.empreinte(id), "tirage " + t + " produit " + id);
                }
            }
            /* aucun nouveau conflit de code chez le grossiste */
            Set<String> conflitsApres = conflits(b, cible);
            conflitsApres.removeAll(conflitsAvant);
            for (String c : conflitsApres) {
                /* un conflit d'avant peut s'etendre a un produit deja present ; jamais un nouveau code partage */
                String code = c.substring(0, c.indexOf('='));
                assertTrue(conflitsAvant.stream().anyMatch(x -> x.startsWith(code + "=")), "tirage " + t + " : " + c);
            }
            succes += bilan.succes;
            echecs += bilan.echecs;
            ignores += bilan.ignores;
            creees += bilan.fichesCreees;
            reactivees += bilan.fichesReactivees;
            details += bilan.details;
            codePris += (int) decisions.stream().filter(d -> d.issue == Issue.CODE_PRIS).count();
            int verifCreees = 0;
            for (Decision d : decisions) {
                if (d.change()) {
                    verifCreees += (d.issue == Issue.FICHE_CREEE ? 1 : 0)
                            + (int) d.details.stream().filter(x -> x.issue == Issue.FICHE_CREEE).count();
                }
            }
            assertEquals(verifCreees, bilan.fichesCreees, "tirage " + t);
        }
        /* le jeu d'essai couvre bien tous les cas */
        assertTrue(succes > 1000 && echecs > 100 && ignores > 100, succes + "/" + echecs + "/" + ignores);
        assertTrue(creees > 300 && reactivees > 100 && details > 50 && codePris > 50,
                creees + "/" + reactivees + "/" + details + "/" + codePris);
    }

    @Test
    void casReelDpciImporteAvecLaborexOuUbipharm() {
        /* produits importes avec Laborex ou Ubipharm comme grossiste principal, fiche chez eux seulement */
        Base b = new Base();
        for (int i = 0; i < 6; i++) {
            String id = "P" + i;
            b.statut.put(id, "enable");
            b.grossiste.put(id, i % 2 == 0 ? "LABOREX" : "UBIPHARM");
            b.cip.put(id, "34009" + (100 + i));
            b.lignes.add(new Ligne("L" + i, id, b.grossiste.get(id), b.cip.get(id), "enable"));
        }
        List<String> tous = new ArrayList<>(b.statut.keySet());
        List<Decision> d = decider(b, tous, "DPCI");
        appliquer(b, d, "DPCI");
        BasculeGrossiste.Bilan bilan = BasculeGrossiste.bilan(d);
        assertEquals(6, bilan.succes);
        assertEquals(6, bilan.fichesCreees);
        assertEquals(0, bilan.echecs);
        for (String id : tous) {
            assertEquals("DPCI", b.grossiste.get(id));
            assertTrue(b.lignes.stream().anyMatch(l -> l.familleId.equals(id) && l.grossisteId.equals("DPCI")
                    && "enable".equals(l.statut) && Objects.equals(l.code, b.cip.get(id))));
            /* l'ancienne fiche reste (grossiste secondaire) */
            assertTrue(b.lignes.stream().anyMatch(
                    l -> l.familleId.equals(id) && !l.grossisteId.equals("DPCI") && "enable".equals(l.statut)));
        }
        /* seconde bascule : rien a faire */
        BasculeGrossiste.Bilan second = BasculeGrossiste.bilan(decider(b, tous, "DPCI"));
        assertEquals(6, second.ignores);
        assertEquals(0, second.succes);
    }
}
