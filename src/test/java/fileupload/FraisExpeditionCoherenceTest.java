package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 17/12, point 7 : frais d'expedition du grossiste a l'import d'une facture.
 * <p>
 * Regles verifiees sur des milliers de factures tirees au hasard (graine fixe), au format UBIPHARM et par le vrai
 * decoupage de l'import en masse ({@link DecoupageBl}) :
 * <ul>
 * <li>frais = somme des quantites x prix des lignes au code des frais, exact (99055120 ou 990551 ne sont pas des frais,
 * casse et espaces de bord ignores) ; les lignes de produits ne sont jamais prises ;</li>
 * <li>produits + frais = HT de la facture ({@link MontantsBl}), jamais negatif ;</li>
 * <li>commande = lignes de produits : l'etat est « prêt » si et seulement si HT = commande + frais ; sans la regle
 * (case decochee), la meme facture serait en ecart des que les frais ne sont pas nuls ;</li>
 * <li>case decochee ou code absent : rien n'est pris (comme avant) ;</li>
 * <li>code saisi sur la fiche : vide = 9905512, lettres et chiffres 1 a 20, sinon refuse.</li>
 * </ul>
 */
class FraisExpeditionCoherenceTest {

    private static final long GRAINE = 20261217L;
    private static final String ENTETE = "Etablissement;N Facture;N ligne;CIP/EAN13;Libelle;Qte cmd;Qte UG;Qte livree;"
            + "Prix de cession;Prix public;N commande;Tva;CIP;CIP;CIP;CIP;CIP";

    @Test
    @DisplayName("Frais = lignes au code exact ; produits + frais = HT de la facture ; pret ssi HT = commande + frais")
    void fraisSurFacturesAuHasard() throws IOException {
        Random r = new Random(GRAINE);
        int avecFrais = 0;
        int ecartsSansRegle = 0;
        for (int cas = 0; cas < 5000; cas++) {
            String code = r.nextInt(4) == 0 ? "FRX" + r.nextInt(100) : FraisExpedition.CODE_DEFAUT;
            boolean actif = r.nextInt(5) != 0;
            int nbProduits = 1 + r.nextInt(12);
            int nbFrais = r.nextInt(3); // 0, 1 ou 2 lignes de frais
            List<String> lignes = new ArrayList<>();
            long produits = 0;
            long fraisAttendus = 0;
            for (int i = 0; i < nbProduits; i++) {
                /* codes de produits, dont des voisins du code des frais (prefixe, suffixe) */
                String cip = r.nextInt(10) == 0 ? (r.nextBoolean() ? code + "0" : code.substring(0, code.length() - 1))
                        : String.valueOf(3000000 + r.nextInt(999999));
                int qte = r.nextInt(6) == 0 ? 0 : 1 + r.nextInt(30);
                int pa = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(50000);
                lignes.add(ligne(i + 1, cip, qte, pa));
                produits += (long) qte * pa;
            }
            for (int k = 0; k < nbFrais; k++) {
                String variante = r.nextBoolean() ? code : " " + code.toLowerCase() + " ";
                int qte = 1 + r.nextInt(2);
                int pa = r.nextInt(80000);
                lignes.add(r.nextInt(lignes.size() + 1), ligne(90 + k, variante, qte, pa));
                fraisAttendus += (long) qte * pa;
            }
            DecoupageBl.Resultat res = DecoupageBl.decouper(new StringReader(ENTETE + "\n" + String.join("\n", lignes)),
                    NumeroBlImport.UBIPHARM);
            assertTrue(res.estValide(), "cas " + cas);
            assertEquals(1, res.getBls().size());
            DecoupageBl.Bl bl = res.getBls().get(0);
            FraisExpedition frais = new FraisExpedition(actif, code);
            long commande = 0;
            for (DecoupageBl.Ligne l : bl.getLignes()) {
                if (!frais.prendre(l.getCode(), l.getQuantite(), l.getPrixAchat())) {
                    commande += l.getMontantHt(); // ligne de la commande
                }
            }
            long ht = bl.getMontants().getHt();
            assertEquals(produits + fraisAttendus, ht, "HT de la facture, cas " + cas);
            if (actif) {
                assertEquals(fraisAttendus, frais.getMontant(), "frais, cas " + cas);
                assertEquals(nbFrais, frais.getLignes());
                assertEquals(produits, commande, "les produits restent tous dans la commande, cas " + cas);
                String etat = BlImportes.etat(bl.getNbLignes(), false, ht, 0L, false,
                        FraisExpedition.montantAttendu(commande, frais.getMontant()));
                assertEquals(BlImportes.PRET, etat, "pret avec la regle, cas " + cas);
                /* une unite de plus sur la commande : ecart */
                assertEquals(BlImportes.ECART, BlImportes.etat(bl.getNbLignes(), false, ht, 0L, false,
                        FraisExpedition.montantAttendu(commande + 1, frais.getMontant())));
                if (fraisAttendus > 0) {
                    avecFrais++;
                    if (BlImportes.ECART.equals(BlImportes.etat(bl.getNbLignes(), false, ht, 0L, false, commande))) {
                        ecartsSansRegle++;
                    }
                }
            } else {
                assertEquals(0, frais.getMontant(), "case decochee : rien n'est pris");
                assertEquals(0, frais.getLignes());
                assertEquals(ht, commande, "case decochee : toutes les lignes restent des lignes");
            }
            assertTrue(frais.getMontant() >= 0 && ht >= 0);
        }
        assertTrue(avecFrais > 1000, "jeu varie : " + avecFrais + " factures avec frais");
        assertEquals(avecFrais, ecartsSansRegle, "sans la regle, toute facture avec frais etait en ecart");
    }

    @Test
    @DisplayName("Code exact, reglage, montant attendu, code de la fiche")
    void reglesUnitaires() {
        FraisExpedition f = new FraisExpedition(true, "9905512");
        assertTrue(f.estFrais("9905512"));
        assertTrue(f.estFrais(" 9905512 "));
        assertFalse(f.estFrais("99055120"));
        assertFalse(f.estFrais("990551"));
        assertFalse(f.estFrais(""));
        assertFalse(f.estFrais(null));
        assertFalse(new FraisExpedition(false, "9905512").estFrais("9905512"));
        assertFalse(new FraisExpedition(true, null).estFrais("9905512"));
        assertFalse(new FraisExpedition(true, "  ").estFrais(""));
        assertTrue(f.prendre("9905512", 1, 17760));
        assertTrue(f.prendre("9905512", 2, 100));
        assertFalse(f.prendre("3000001253372", 20, 2005));
        assertEquals(17960, f.getMontant());
        assertEquals(2, f.getLignes());
        assertEquals(148000 + 17760, FraisExpedition.montantAttendu(148000, 17760L));
        assertEquals(148000, FraisExpedition.montantAttendu(148000, null));
        assertEquals("9905512", FraisExpedition.codeValide(""));
        assertEquals("9905512", FraisExpedition.codeValide(null));
        assertEquals("FRAIS01", FraisExpedition.codeValide(" FRAIS01 "));
        assertNull(FraisExpedition.codeValide("99-055"));
        assertNull(FraisExpedition.codeValide("123456789012345678901"));
        assertEquals("12345678901234567890", FraisExpedition.codeValide("12345678901234567890"));
        /* la facture ABJ 651498 de l'exemple : 40 100 + 107 900 de produits, 17 760 de frais, HT 165 760 */
        assertEquals(165760, FraisExpedition.montantAttendu(40100 + 107900, 17760L));
    }

    private static String ligne(int n, String cip, int qte, int pa) {
        return "ABJ;651498;" + n + ";" + cip + ";LIGNE " + n + ";" + qte + ";0;" + qte + ";" + pa + ".0;" + (pa + 100)
                + ".0;53630;0.0;;;;;";
    }
}
