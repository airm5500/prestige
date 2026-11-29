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

    /**
     * Vidage (case « Vider les DCI existantes ») : toutes les DCI et tous les liens retires, puis seules les DCI des
     * produits reconnus recreees depuis le fichier. Regles verifiees sur 5000 tirages :
     * <ul>
     * <li>produits reconnus comme sans vidage (meme regle, memes DCI possibles) ;</li>
     * <li>DCI recreee : nom du fichier sans accent (celui de la base si le fichier n'en donne pas), ancien identifiant
     * si le code existait, sinon celui tire du code, jamais celui d'une autre DCI ;</li>
     * <li>apres : un lien actif par produit mis a jour, vers la DCI de son code ; aucun autre lien ; aucune DCI sans
     * produit ; identifiants et codes uniques ; un lien d'avant vers la meme DCI garde son identifiant ;</li>
     * <li>retires = avant - repris ; rejouer le vidage avec le meme fichier redonne le meme resultat, et une mise a
     * jour sans vidage n'a plus rien a faire ;</li>
     * <li>l'empreinte change des qu'une DCI ou un lien change, meme sans rapport avec le fichier.</li>
     * </ul>
     */
    @Test
    void vidageAuHasard() {
        Random r = new Random(20261130L);
        int modifies = 0, reprises = 0, nouvelles = 0, perdus = 0, nomBase = 0, liensRepris = 0, ambigus = 0;
        for (int t = 0; t < 5000; t++) {
            Cas c = tirer(r);
            Plan p = MiseAJourDci.calculerApresVidage(c.fichier, c.produits, c.dcis);
            assertTrue(p.vidage);
            Map<String, Dci> baseParCode = new HashMap<>();
            Set<String> idsBase = new HashSet<>();
            for (Dci d : c.dcis) {
                idsBase.add(d.id);
                if (!d.code.isEmpty()) {
                    baseParCode.put(d.code.toUpperCase(Locale.ROOT), d);
                }
            }
            // reconnaissance : comme sans vidage
            Map<String, Reconnu> parProduit = new HashMap<>();
            for (Reconnu x : p.produits) {
                parProduit.put(x.produit, x);
                assertTrue(x.liens.isEmpty(), "vidage : aucun lien avant, cas " + t);
            }
            for (Produit pr : c.produits) {
                int[] regle = { 0 };
                Set<String> att = reference(c, pr, regle);
                Reconnu x = parProduit.get(pr.id);
                if (att.isEmpty()) {
                    assertNull(x, "cas " + t);
                    continue;
                }
                assertEquals(regle[0], x.regle, "cas " + t);
                assertEquals(att, x.codesDci, "cas " + t);
                ambigus += x.ambigu() ? 1 : 0;
            }
            // DCI recreees : nom et identifiant
            Set<String> idsPris = new HashSet<>();
            for (DciRetenue d : p.dci.values()) {
                String nom = "";
                for (Ligne l : c.fichier) {
                    if (l.codeDci.equals(d.code) && l.nomDci.compareTo(nom) > 0) {
                        nom = l.nomDci;
                    }
                }
                Dci b = baseParCode.get(d.code);
                if (nom.isEmpty() && b != null) {
                    nom = b.nom;
                    nomBase++;
                }
                assertEquals(nom, d.nom, "cas " + t + " code " + d.code);
                assertEquals(nom.isEmpty() ? MiseAJourDci.ORIGINE_SANS_NOM : MiseAJourDci.ORIGINE_A_CREER, d.origine);
                assertNull(d.id);
                assertFalse(d.aReactiver);
                if (d.idFinal() != null) {
                    if (b != null) {
                        assertEquals(b.id, d.idFinal(), "ancien identifiant, cas " + t);
                    } else {
                        assertFalse(idsBase.contains(d.idFinal()), "identifiant d'une autre DCI, cas " + t);
                    }
                    assertTrue(idsPris.add(d.idFinal()), "identifiant en double, cas " + t);
                }
            }
            // apres : DCI et liens
            List<Dci> dciApres = MiseAJourDci.dciApresVidage(p);
            List<Lien> liensApres = MiseAJourDci.liensApresVidage(p, c.liens);
            Map<String, Dci> apresParId = new HashMap<>();
            Set<String> codes = new HashSet<>();
            for (Dci d : dciApres) {
                assertTrue(apresParId.put(d.id, d) == null, "DCI en double, cas " + t);
                assertTrue(codes.add(MiseAJourDci.code(d.code)), "code en double, cas " + t);
                assertTrue(d.active());
                assertTrue(d.nom.length() <= MiseAJourDci.NOM_MAX);
                assertEquals(Normalizer.normalize(d.nom, Normalizer.Form.NFD).replaceAll("\\p{M}", ""), d.nom,
                        "nom sans accent, cas " + t);
                reprises += idsBase.contains(d.id) ? 1 : 0;
                nouvelles += idsBase.contains(d.id) ? 0 : 1;
            }
            Map<String, Lien> lienParProduit = new HashMap<>();
            Set<String> idsLiens = new HashSet<>(), dciLiees = new HashSet<>();
            for (Lien x : liensApres) {
                assertTrue(lienParProduit.put(x.produit, x) == null, "un seul lien par produit, cas " + t);
                assertTrue(idsLiens.add(x.id), "identifiant de lien en double, cas " + t);
                assertTrue(apresParId.containsKey(x.dci), "lien vers une DCI absente, cas " + t);
                assertTrue(x.actif());
                dciLiees.add(x.dci);
            }
            assertEquals(apresParId.keySet(), dciLiees, "aucune DCI sans produit, cas " + t);
            for (Produit pr : c.produits) {
                Reconnu x = parProduit.get(pr.id);
                boolean garde = x != null && !x.ambigu() && x.dci != null
                        && !MiseAJourDci.ORIGINE_SANS_NOM.equals(x.dci.origine);
                Lien l = lienParProduit.get(pr.id);
                assertEquals(garde, l != null, "produit " + pr.id + " lie ssi reconnu sans ambiguite, cas " + t);
                if (l == null) {
                    boolean avait = false;
                    for (Lien y : c.liens) {
                        avait |= y.produit.equals(pr.id);
                    }
                    perdus += avait ? 1 : 0;
                    continue;
                }
                modifies++;
                assertEquals(x.dci.code, MiseAJourDci.code(apresParId.get(l.dci).code));
                // identifiant du lien : celui d'avant vers la meme DCI (l'actif d'abord), sinon tire du couple
                Lien avant = null;
                for (Lien y : c.liens) {
                    if (y.produit.equals(pr.id) && y.dci.equals(l.dci)
                            && (avant == null || (y.actif() && !avant.actif()))) {
                        avant = y;
                    }
                }
                assertEquals(avant != null ? avant.id : MiseAJourDci.idLienCree(pr.id, l.dci), l.id, "cas " + t);
                liensRepris += avant != null ? 1 : 0;
            }
            // retires = avant - repris
            int dciReprises = 0, liensGardes = 0;
            for (Dci d : c.dcis) {
                dciReprises += apresParId.containsKey(d.id) ? 1 : 0;
            }
            for (Lien x : c.liens) {
                liensGardes += idsLiens.contains(x.id) ? 1 : 0;
            }
            assertTrue(dciReprises <= dciApres.size() && liensGardes <= liensApres.size());
            // rejouer le vidage : meme resultat ; puis mise a jour sans vidage : plus rien a faire
            Plan p2 = MiseAJourDci.calculerApresVidage(c.fichier, c.produits, dciApres);
            assertEquals(MiseAJourDci.etat(dciApres, liensApres),
                    MiseAJourDci.etat(MiseAJourDci.dciApresVidage(p2), MiseAJourDci.liensApresVidage(p2, liensApres)),
                    "vidage rejouable, cas " + t);
            Plan p3 = MiseAJourDci.calculer(c.fichier, c.produits, dciApres, liensApres);
            assertTrue(p3.aModifier().isEmpty() && p3.aCreer().isEmpty(), "point fixe, cas " + t);
            // empreinte : sensible a toute la base, independante de l'ordre
            String e = MiseAJourDci.empreinteVidage(p, c.dcis, c.liens);
            List<Dci> inverse = new ArrayList<>(c.dcis);
            java.util.Collections.reverse(inverse);
            assertEquals(e, MiseAJourDci.empreinteVidage(p, inverse, c.liens));
            List<Lien> plus = new ArrayList<>(c.liens);
            plus.add(new Lien("Lailleurs", "Pailleurs", "Dailleurs", "enable"));
            assertNotEquals(e, MiseAJourDci.empreinteVidage(p, c.dcis, plus));
            if (!c.dcis.isEmpty()) {
                List<Dci> renommee = new ArrayList<>(c.dcis);
                Dci d = renommee.get(0);
                renommee.set(0, new Dci(d.id, d.code, d.nom + "X", d.statut, d.creation));
                assertNotEquals(e, MiseAJourDci.empreinteVidage(p, renommee, c.liens));
            }
            assertNotEquals(e, p.empreinte());
        }
        assertTrue(
                modifies > 2000 && reprises > 300 && nouvelles > 300 && perdus > 300 && nomBase > 30
                        && liensRepris > 100 && ambigus > 300,
                modifies + " " + reprises + " " + nouvelles + " " + perdus + " " + nomBase + " " + liensRepris + " "
                        + ambigus);
    }

    @Test
    void vidageNePrendJamaisLIdentifiantDUneAutreDci() {
        Cas c = new Cas();
        c.produits.add(new Produit("P1", "X", "3400001"));
        // la DCI D a l'identifiant que le code NEW donnerait, mais un autre code : elle disparait, NEW en prend un
        // autre
        c.dcis.add(new Dci(MiseAJourDci.idDciCreee("NEW"), "OLD", "ANCIENNE", "enable", "2026-01-01 00:00:00"));
        c.dcis.add(new Dci("D2", "ab1", "Acéclofénac", "delete", "2026-01-01 00:00:00"));
        c.produits.add(new Produit("P2", "Y", "3400002"));
        c.liens.add(new Lien("L2", "P2", "D2", "disable"));
        c.fichier.add(new Ligne(1, "3400001", "", "X", "NEW", "NOUVELLE"));
        c.fichier.add(new Ligne(2, "3400002", "", "Y", "AB1", ""));
        Plan p = MiseAJourDci.calculerApresVidage(c.fichier, c.produits, c.dcis);
        List<Dci> apres = MiseAJourDci.dciApresVidage(p);
        assertEquals(2, apres.size());
        Dci nouvelle = apres.get(0).code.equals("NEW") ? apres.get(0) : apres.get(1);
        Dci reprise = apres.get(0).code.equals("NEW") ? apres.get(1) : apres.get(0);
        assertEquals(MiseAJourDci.idDciCreee("NEW|2"), nouvelle.id);
        // code existant (en minuscules en base), sans nom dans le fichier : ancien identifiant, nom de la base sans
        // accent, active ; le lien d'avant garde son identifiant et redevient actif
        assertEquals("D2", reprise.id);
        assertEquals("AB1", reprise.code);
        assertEquals("Aceclofenac", reprise.nom);
        assertEquals("enable", reprise.statut);
        List<Lien> liens = MiseAJourDci.liensApresVidage(p, c.liens);
        Lien l2 = liens.get(0).produit.equals("P2") ? liens.get(0) : liens.get(1);
        assertEquals("L2", l2.id);
        assertEquals("enable", l2.statut);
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
