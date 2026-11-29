package rest.service.impl.dci;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import rest.service.impl.dci.MiseAJourDci.Dci;
import rest.service.impl.dci.MiseAJourDci.DciRetenue;
import rest.service.impl.dci.MiseAJourDci.Lien;
import rest.service.impl.dci.MiseAJourDci.Ligne;
import rest.service.impl.dci.MiseAJourDci.Plan;
import rest.service.impl.dci.MiseAJourDci.Produit;
import rest.service.impl.dci.MiseAJourDci.Reconnu;

/**
 * Plan du 29/11, point 8 : mise a jour des DCI des produits. Sur des milliers de bases et de fichiers tires au hasard
 * (graine fixe), le calcul est compare a une reference ecrite a part, ligne par ligne, et ses regles sont verifiees :
 * <ul>
 * <li>regle du produit = la plus sure qui le reconnait (CIP, puis ancien code, puis libelle), ses DCI possibles =
 * celles du fichier a ce niveau ; ambigu (plusieurs DCI) = jamais modifie ;</li>
 * <li>DCI : par code, sinon par nom (active puis la plus ancienne), sinon creee ; sans nom = produit non modifie ;</li>
 * <li>apres application : chaque produit modifie a exactement une DCI, active, celle du fichier ; les autres produits
 * gardent leurs liens ; relancer le meme fichier ne modifie plus rien ;</li>
 * <li>l'empreinte change des qu'un lien d'un produit a modifier change.</li>
 * </ul>
 */
class MiseAJourDciCoherenceTest {

    static final String[] NOMS = { "AMOXICILLINE", "Amoxicilline", "AMOXI CILLINE", "ACÉCLOFENAC", "ACECLOFENAC",
            "PARACETAMOL", "Paracétamol", "IBUPROFENE", "IBUPROFÈNE", "OMEPRAZOLE", "", "METFORMINE" };
    static final String[] LIBELLES = { "DOLIPRANE 1G CPR", "doliprane 1g cpr", " DOLIPRANE 1G CPR ", "EFFERALGAN 500",
            "ÉFFERALGAN 500", "AUGMENTIN 1G", "SPASFON LYOC", "SMECTA SACH", "" };

    static String code(Random r, int pool) {
        return r.nextInt(8) == 0 ? "" : String.valueOf(3400000 + r.nextInt(pool));
    }

    static class Cas {
        List<Ligne> fichier = new ArrayList<>();
        List<Produit> produits = new ArrayList<>();
        List<Dci> dcis = new ArrayList<>();
        List<Lien> liens = new ArrayList<>();
    }

    static Cas tirer(Random r) {
        Cas c = new Cas();
        int nbDci = r.nextInt(8);
        for (int i = 0; i < nbDci; i++) {
            c.dcis.add(new Dci("D" + i, r.nextInt(5) == 0 ? "" : "C" + r.nextInt(12) + (i % 3 == 0 ? "" : "x" + i),
                    NOMS[r.nextInt(NOMS.length)], r.nextInt(4) == 0 ? "delete" : "enable",
                    "2026-0" + (1 + r.nextInt(9)) + "-01 00:00:00"));
        }
        // codes uniques en base (cle unique sur str_CODE)
        Set<String> vus = new HashSet<>();
        c.dcis.removeIf(d -> !d.code.isEmpty() && !vus.add(MiseAJourDci.code(d.code)));
        int nbProd = 1 + r.nextInt(12);
        for (int i = 0; i < nbProd; i++) {
            c.produits.add(new Produit("P" + i, LIBELLES[r.nextInt(LIBELLES.length)], code(r, 15), code(r, 15),
                    code(r, 15), code(r, 15), code(r, 15)));
            int nl = r.nextInt(4);
            for (int k = 0; k < nl && !c.dcis.isEmpty(); k++) {
                Dci d = c.dcis.get(r.nextInt(c.dcis.size()));
                c.liens.add(new Lien("L" + i + "_" + k, "P" + i, d.id,
                        r.nextInt(5) == 0 ? "disable" : r.nextInt(6) == 0 ? null : "enable"));
            }
        }
        int nbLignes = r.nextInt(15);
        for (int i = 0; i < nbLignes; i++) {
            String cd = r.nextInt(10) == 0 ? "" : "C" + r.nextInt(12) + (r.nextInt(3) == 0 ? "" : "x" + r.nextInt(8));
            c.fichier.add(new Ligne(i + 1, code(r, 15), r.nextBoolean() ? "" : code(r, 15),
                    LIBELLES[r.nextInt(LIBELLES.length)], r.nextBoolean() ? cd.toLowerCase(Locale.ROOT) : cd,
                    NOMS[r.nextInt(NOMS.length)]));
        }
        return c;
    }

    /* ---------------------------------------------------------------- reference, ecrite a part */

    static String sans(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT);
    }

    static Set<String> reference(Cas c, Produit p, int[] regle) {
        for (int r = 1; r <= 3; r++) {
            Set<String> s = new TreeSet<>();
            for (Ligne l : c.fichier) {
                if (l.codeDci.isEmpty()) {
                    continue;
                }
                boolean ok = false;
                if (r == 3) {
                    ok = !l.libelle.isEmpty() && sans(p.nom.trim()).equals(l.libelle);
                } else {
                    String k = r == 1 ? l.picode : l.psacip;
                    for (String x : p.codes) {
                        ok |= !k.isEmpty() && x.trim().toUpperCase(Locale.ROOT).equals(k);
                    }
                }
                if (ok) {
                    s.add(l.codeDci);
                }
            }
            if (!s.isEmpty()) {
                regle[0] = r;
                return s;
            }
        }
        return s0();
    }

    static Set<String> s0() {
        return new TreeSet<>();
    }

    /** {origine, id} attendus pour un code DCI du fichier. */
    static String[] dciAttendue(Cas c, String code) {
        String nom = "";
        for (Ligne l : c.fichier) {
            if (l.codeDci.equals(code) && l.nomDci.compareTo(nom) > 0) {
                nom = l.nomDci;
            }
        }
        for (Dci d : c.dcis) {
            if (!d.code.isEmpty() && d.code.toUpperCase(Locale.ROOT).equals(code)) {
                return new String[] { MiseAJourDci.ORIGINE_CODE, d.id };
            }
        }
        if (!nom.isEmpty()) {
            // active = active en base, ou reprise par son code par une ligne du fichier (elle sera reactivee)
            Set<String> parCode = new HashSet<>();
            for (Ligne l : c.fichier) {
                for (Dci d : c.dcis) {
                    if (!l.codeDci.isEmpty() && !d.code.isEmpty()
                            && d.code.toUpperCase(Locale.ROOT).equals(l.codeDci)) {
                        parCode.add(d.id);
                    }
                }
            }
            Dci best = null;
            for (Dci d : c.dcis) {
                boolean a = d.active() || parCode.contains(d.id);
                boolean b = best != null && (best.active() || parCode.contains(best.id));
                if (sans(d.nom.replace(" ", "")).equals(sans(nom.replace(" ", "")))) {
                    if (best == null || (a && !b) || (a == b && (d.creation.compareTo(best.creation) < 0
                            || (d.creation.equals(best.creation) && d.id.compareTo(best.id) < 0)))) {
                        best = d;
                    }
                }
            }
            if (best != null) {
                return new String[] { MiseAJourDci.ORIGINE_NOM, best.id };
            }
            return new String[] { MiseAJourDci.ORIGINE_A_CREER, null };
        }
        return new String[] { MiseAJourDci.ORIGINE_SANS_NOM, null };
    }

    /** Application simulee : liens apres la mise a jour (comme MiseAJourDciService.appliquer). */
    static List<Lien> appliquer(Plan p, List<Lien> liens, List<Dci> dcis) {
        Map<String, Reconnu> m = new HashMap<>();
        for (Reconnu r : p.aModifier()) {
            m.put(r.produit, r);
        }
        List<Lien> apres = new ArrayList<>();
        Set<String> servis = new HashSet<>();
        for (Lien x : liens) {
            Reconnu r = m.get(x.produit);
            if (r == null) {
                apres.add(x);
            } else if (!servis.contains(x.produit) && x.dci.equals(r.dci.idFinal())) {
                // le lien garde : vers la DCI du fichier, l'actif d'abord
                Lien garde = null;
                for (Lien y : liens) {
                    if (y.produit.equals(x.produit) && y.dci.equals(x.dci)
                            && (garde == null || (y.actif() && !garde.actif()))) {
                        garde = y;
                    }
                }
                apres.add(new Lien(garde.id, x.produit, x.dci, "enable"));
                servis.add(x.produit);
            }
        }
        for (Reconnu r : m.values()) {
            if (!servis.contains(r.produit)) {
                apres.add(new Lien(MiseAJourDci.idLienCree(r.produit, r.dci.idFinal()), r.produit, r.dci.idFinal(),
                        "enable"));
            }
        }
        for (DciRetenue d : p.aCreer()) {
            dcis.add(new Dci(d.idFinal(), d.code, d.nomCree(), "enable", "2026-11-29 00:00:00"));
        }
        for (DciRetenue d : p.aReactiver()) {
            for (int i = 0; i < dcis.size(); i++) {
                Dci x = dcis.get(i);
                if (x.id.equals(d.id)) {
                    dcis.set(i, new Dci(x.id, x.code, x.nom, "enable", x.creation));
                }
            }
        }
        return apres;
    }

    @Test
    void tiragesAuHasard() {
        Random r = new Random(20261129L);
        int modifies = 0, ambigus = 0, crees = 0, parNom = 0, sansNom = 0, reactives = 0, dejaAJour = 0;
        for (int t = 0; t < 5000; t++) {
            Cas c = tirer(r);
            Plan p = MiseAJourDci.calculer(c.fichier, c.produits, c.dcis, c.liens);
            // DCI du fichier : origine et identifiant
            for (DciRetenue d : p.dci.values()) {
                String[] att = dciAttendue(c, d.code);
                assertEquals(att[0], d.origine, "cas " + t + " code " + d.code);
                assertEquals(att[1], d.id, "cas " + t + " code " + d.code);
                parNom += MiseAJourDci.ORIGINE_NOM.equals(d.origine) ? 1 : 0;
                sansNom += MiseAJourDci.ORIGINE_SANS_NOM.equals(d.origine) ? 1 : 0;
            }
            // produits : regle et DCI possibles, ligne par ligne
            Map<String, Reconnu> parProduit = new HashMap<>();
            for (Reconnu x : p.produits) {
                parProduit.put(x.produit, x);
            }
            for (Produit pr : c.produits) {
                int[] regle = { 0 };
                Set<String> att = reference(c, pr, regle);
                Reconnu x = parProduit.get(pr.id);
                if (att.isEmpty()) {
                    assertNull(x, "cas " + t + " produit " + pr.id + " non reconnu");
                    continue;
                }
                assertEquals(regle[0], x.regle, "cas " + t + " regle " + pr.id);
                assertEquals(att, x.codesDci, "cas " + t + " dci " + pr.id);
                if (x.ambigu()) {
                    ambigus++;
                    assertFalse(x.aModifier());
                }
            }
            assertEquals(parProduit.size(), p.produits.size());
            List<Reconnu> m = p.aModifier();
            for (Reconnu x : m) {
                assertFalse(x.ambigu() || MiseAJourDci.ORIGINE_SANS_NOM.equals(x.dci.origine) || x.dejaAJour());
                assertTrue(x.dci.idFinal() != null);
            }
            for (Reconnu x : p.produits) {
                dejaAJour += x.dejaAJour() ? 1 : 0;
            }
            modifies += m.size();
            crees += p.aCreer().size();
            reactives += p.aReactiver().size();
            // application simulee
            List<Dci> dcisApres = new ArrayList<>(c.dcis);
            List<Lien> apres = appliquer(p, c.liens, dcisApres);
            Map<String, List<Lien>> lp = new HashMap<>();
            for (Lien x : apres) {
                lp.computeIfAbsent(x.produit, k -> new ArrayList<>()).add(x);
            }
            Set<String> touches = new HashSet<>();
            for (Reconnu x : m) {
                touches.add(x.produit);
                List<Lien> l = lp.get(x.produit);
                assertEquals(1, l.size(), "une seule DCI, cas " + t);
                assertEquals(x.dci.idFinal(), l.get(0).dci);
                assertTrue(l.get(0).actif());
            }
            for (Lien x : c.liens) {
                if (!touches.contains(x.produit)) {
                    assertTrue(apres.contains(x), "liens des autres produits inchanges, cas " + t);
                }
            }
            // codes uniques apres creation
            Set<String> codes = new HashSet<>();
            for (Dci d : dcisApres) {
                assertTrue(d.code.isEmpty() || codes.add(MiseAJourDci.code(d.code)), "code DCI en double, cas " + t);
            }
            // relancer le meme fichier : plus rien a faire
            Plan p2 = MiseAJourDci.calculer(c.fichier, c.produits, dcisApres, apres);
            if (!p2.aModifier().isEmpty()) {
                assertTrue(false, "rejouable sans effet, cas " + t + " : " + diag(p, p2, c, apres));
            }
            assertTrue(p2.aCreer().isEmpty());
            // empreinte : sensible a un lien d'un produit a modifier
            if (!m.isEmpty()) {
                Reconnu x = m.get(0);
                List<Lien> autres = new ArrayList<>(c.liens);
                autres.add(new Lien("Lnouveau", x.produit, "Dautre", "enable"));
                assertNotEquals(p.empreinte(),
                        MiseAJourDci.calculer(c.fichier, c.produits, c.dcis, autres).empreinte());
                assertEquals(p.empreinte(), MiseAJourDci.calculer(c.fichier, c.produits, c.dcis, c.liens).empreinte());
            }
        }
        // les tirages couvrent tous les cas
        assertTrue(
                modifies > 2000 && ambigus > 300 && crees > 300 && parNom > 300 && sansNom > 100 && reactives > 100
                        && dejaAJour > 50,
                modifies + " " + ambigus + " " + crees + " " + parNom + " " + sansNom + " " + reactives + " "
                        + dejaAJour);
    }

    static String diag(Plan p, Plan p2, Cas c, List<Lien> apres) {
        StringBuilder sb = new StringBuilder();
        for (Reconnu x : p2.aModifier()) {
            sb.append(" | ").append(x.produit).append(" regle ").append(x.regle).append(" dci ").append(x.dci.code)
                    .append(" ").append(x.dci.origine).append(" id ").append(x.dci.id).append(" reac ")
                    .append(x.dci.aReactiver).append(" liens ");
            for (Lien l : x.liens) {
                sb.append(l.id).append('/').append(l.dci).append('/').append(l.statut).append(' ');
            }
        }
        for (Reconnu x : p.aModifier()) {
            sb.append(" | avant ").append(x.produit).append(" -> ").append(x.dci.code).append(" ").append(x.dci.origine)
                    .append(" ").append(x.dci.idFinal());
        }
        for (Dci d : c.dcis) {
            sb.append(" | base ").append(d.id).append(" ").append(d.code).append(" ").append(d.nom).append(" ")
                    .append(d.statut);
        }
        return sb.toString();
    }

    @Test
    void identifiantsCommeLeScript() {
        // valeurs calculees par MariaDB : CONCAT('98', LPAD(CONV(LEFT(MD5(x), 14), 16, 10), 18, '0'))
        assertEquals("98040671426938713595", MiseAJourDci.idDciCreee("AA01"));
        assertEquals("98051011426856499362", MiseAJourDci.idDciCreee("ÉZ9")); // MD5 des octets UTF-8
        assertEquals("99054318105883389133", MiseAJourDci.idLienCree("F1", "D2"));
        Random r = new Random(29112026L);
        for (int i = 0; i < 2000; i++) {
            String id = MiseAJourDci.idDciCreee("C" + r.nextInt());
            assertEquals(20, id.length());
            assertTrue(id.matches("98\\d{18}"));
        }
    }

    @Test
    void nomCreeSansAccentEtCoupe() {
        Cas c = new Cas();
        c.produits.add(new Produit("P1", "X", "3400001"));
        c.fichier.add(new Ligne(1, "3400001", "", "X", "Z9", "ACÉCLOFÉNAC + ÈTRE TRÈS LONG NOM QUI DÉPASSE QUARANTE"));
        Plan p = MiseAJourDci.calculer(c.fichier, c.produits, c.dcis, c.liens);
        DciRetenue d = p.aCreer().get(0);
        assertEquals("ACECLOFENAC + ETRE TRES LONG NOM QUI DEP", d.nomCree());
        assertEquals(40, d.nomCree().length());
    }

    @Test
    void colonnesDuFichier() {
        assertTrue(Arrays.equals(new int[] { 0, 1, 2, 3, 4 },
                MiseAJourDci.colonnes(Arrays.asList("PICODE", "PSACIP", "PSLIBPSLIBC", "PBDCIC", "DCLIB"))));
        assertTrue(Arrays.equals(new int[] { 4, -1, 0, 1, 2 },
                MiseAJourDci.colonnes(Arrays.asList("Libellé", "Code DCI", "DCI", "Prix", "Code CIP"))));
        assertThrows(IllegalArgumentException.class, () -> MiseAJourDci.colonnes(Arrays.asList("PICODE", "DCLIB")));
        assertThrows(IllegalArgumentException.class, () -> MiseAJourDci.colonnes(Arrays.asList("PBDCIC", "DCLIB")));
        List<List<String>> d = Arrays.asList(Arrays.asList(" 8066547 ", "", "ACLAV", "aa01", "AMOX"),
                Arrays.asList("1"));
        List<Ligne> l = MiseAJourDci.lignes(d, new int[] { 0, 1, 2, 3, 4 });
        assertEquals("8066547", l.get(0).picode);
        assertEquals("AA01", l.get(0).codeDci);
        assertEquals(2, l.get(1).numero);
        assertEquals("", l.get(1).codeDci);
    }
}
