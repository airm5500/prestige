package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TGrossiste;
import dal.TSuggestionOrder;
import dal.TSuggestionOrderDetails;
import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 09/12 (produits sous seuil non suggeres, point 3) : texte de la trace de suppression d'une suggestion. Regles :
 * reference, grossiste, statut, nombre de produits et utilisateur toujours presents ; chaque produit ecrit l'est avec
 * son CIP et sa quantite, dans l'ordre ; produits ecrits + « et N autres » = nombre de produits ; jamais plus long que
 * la colonne du journal (2000, reference ajoutee par le journal). Graine fixe, 3000 suggestions tirees au hasard.
 */
class SuppressionSuggestionTraceTest {

    private static final Pattern PRODUIT = Pattern.compile("(\\d{6,8}) [^;]*? x(\\d+)");
    private static final Pattern AUTRES = Pattern.compile("et (\\d+) autres produits$");

    @Test
    @DisplayName("trace de suppression : 3000 suggestions tirees au hasard (graine 912)")
    void coherence() {
        Random r = new Random(912);
        TUser user = new TUser();
        user.setStrFIRSTNAME("Awa");
        user.setStrLASTNAME("Kone");
        for (int cas = 0; cas < 3000; cas++) {
            int n = cas % 10 == 0 ? 0 : (cas % 7 == 0 ? 200 + r.nextInt(300) : 1 + r.nextInt(40));
            TSuggestionOrder s = new TSuggestionOrder("S" + cas);
            s.setStrREF("REF" + cas);
            s.setStrSTATUT(cas % 2 == 0 ? "auto" : "pending");
            TGrossiste g = new TGrossiste();
            g.setStrLIBELLE("GROSSISTE " + (cas % 5));
            s.setLgGROSSISTEID(g);
            List<TSuggestionOrderDetails> lignes = new ArrayList<>();
            List<String> attendus = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                TFamille f = new TFamille();
                String cip = String.valueOf(1000000 + r.nextInt(8999999));
                f.setIntCIP(cip);
                f.setStrNAME("PRODUIT " + "X".repeat(r.nextInt(60)));
                TSuggestionOrderDetails ligne = new TSuggestionOrderDetails("D" + i);
                ligne.setLgFAMILLEID(f);
                int qte = r.nextInt(4) == 0 ? 0 : 1 + r.nextInt(500);
                ligne.setIntNUMBER(qte);
                lignes.add(ligne);
                attendus.add(cip + "|" + qte);
            }
            s.setTSuggestionOrderDetailsCollection(lignes);
            String t = SuggestionImpl.descriptionSuppression(s, user);
            String msg = "cas " + cas + " : " + t;
            assertTrue(t.length() <= 1800, msg);
            assertTrue(t.startsWith("Suppression de la suggestion REF" + cas + " (GROSSISTE " + (cas % 5)), msg);
            assertTrue(t.contains("statut " + s.getStrSTATUT()), msg);
            assertTrue(t.contains(", " + n + (n > 1 ? " produits)" : " produit)")), msg);
            assertTrue(t.contains(" par Awa Kone : "), msg);
            Matcher m = PRODUIT.matcher(t.substring(t.indexOf(" : ") + 3));
            int ecrits = 0;
            while (m.find()) {
                assertEquals(attendus.get(ecrits), m.group(1) + "|" + m.group(2), msg);
                ecrits++;
            }
            Matcher autres = AUTRES.matcher(t);
            int reste = autres.find() ? Integer.parseInt(autres.group(1)) : 0;
            assertEquals(n, ecrits + reste, msg);
            if (n > 0 && n < 10) {
                assertEquals(0, reste, msg);
            }
        }
    }

    @Test
    @DisplayName("trace de retrait de produits : 3000 retraits tires au hasard (graine 913), motifs varies")
    void coherenceRetrait() {
        Random r = new Random(913);
        TUser user = new TUser();
        user.setStrFIRSTNAME("Awa");
        user.setStrLASTNAME("Kone");
        String[] motifs = { "SUPPRESSION_USER", "SUPPRESSION_EQUIVALENCE_DCI", "AUTRE" };
        for (int cas = 0; cas < 3000; cas++) {
            int n = cas % 7 == 0 ? 150 + r.nextInt(300) : 1 + r.nextInt(30);
            List<String> produits = new ArrayList<>();
            List<String> attendus = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                String cip = String.valueOf(1000000 + r.nextInt(8999999));
                int qte = r.nextInt(4) == 0 ? 0 : 1 + r.nextInt(500);
                produits.add(cip + " PRODUIT " + "Y".repeat(r.nextInt(60)) + " x" + qte);
                attendus.add(cip + "|" + qte);
            }
            String motif = motifs[cas % 3];
            String t = SuggestionImpl.descriptionRetrait("REF" + cas, cas % 4 == 0 ? null : "GROSSISTE", "auto", motif,
                    user, produits);
            String msg = "cas " + cas + " : " + t;
            assertTrue(t.length() <= 1800, msg);
            assertTrue(t.startsWith(
                    "Retrait de " + n + (n > 1 ? " produits" : " produit") + " de la suggestion REF" + cas + " ("),
                    msg);
            assertTrue(t.contains(cas % 4 == 0 ? "(statut auto" : "(GROSSISTE, statut auto"), msg);
            assertTrue(t.contains(", motif "
                    + (cas % 3 == 0 ? "retire par l'utilisateur" : cas % 3 == 1 ? "equivalence DCI" : "AUTRE")
                    + ") par Awa Kone : "), msg);
            Matcher m = PRODUIT.matcher(t.substring(t.indexOf(" : ") + 3));
            int ecrits = 0;
            while (m.find()) {
                assertEquals(attendus.get(ecrits), m.group(1) + "|" + m.group(2), msg);
                ecrits++;
            }
            Matcher autres = AUTRES.matcher(t);
            int reste = autres.find() ? Integer.parseInt(autres.group(1)) : 0;
            assertEquals(n, ecrits + reste, msg);
        }
    }
}
