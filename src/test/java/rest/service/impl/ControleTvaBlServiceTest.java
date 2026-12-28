package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TEmplacement;
import dal.TUser;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Controle de la TVA d'un bon (demande du 26/12) : appels entre services et quantites facturees, sans base. */
class ControleTvaBlServiceTest {

    private String parametre = "1";
    private final List<Object[]> lignes = new ArrayList<>();
    private final List<Object[]> blv = new ArrayList<>();
    /** Fichier importe : {produit, taux} ; et {lignes non reprises, somme quantite x prix x taux}. */
    private final List<Object[]> fichier = new ArrayList<>();
    private final Object[] absentes = { 0, 0 };
    private final List<Object[]> bons = new ArrayList<>();
    private final List<Object[]> facturees = new ArrayList<>();
    private final List<Object[]> lignesBon = new ArrayList<>();
    private final List<String> motifs = new ArrayList<>();
    private final List<String> ecrites = new ArrayList<>();
    private final List<String> lues = new ArrayList<>();
    private final Map<Integer, Object> parametres = new HashMap<>();

    private ControleTvaBlService service() throws Exception {
        EntityManager em = (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                    lues.add((String) a[0]);
                    return requete((String) a[0]);
                });
        ControleTvaBlService s = new ControleTvaBlService();
        Field f = ControleTvaBlService.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em);
        return s;
    }

    private Query requete(String sql) {
        List<?> r = sql.contains("t_parameters") ? Collections.singletonList(parametre)
                : sql.contains("AS non_reprises") ? Collections.singletonList(absentes)
                        : sql.contains("ligne_import_grossiste") ? fichier : sql.contains("AND int_VALUE IS NOT NULL")
                                ? List.of(new Object[] { 0, "1" }, new Object[] { 18, "2" }, new Object[] { 9, "3" })
                                : sql.contains("SELECT motif FROM t_bl_tva_controle") ? motifs
                                        : sql.contains("AS produits") ? bons
                                                : sql.contains("AS bon_facture") ? facturees
                                                        : sql.contains("AS bon_ligne") ? lignesBon
                                                                : sql.contains("t_pharmaml_blv_ligne") ? blv : lignes;
        return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                (p, m, a) -> {
                    if ("setParameter".equals(m.getName())) {
                        parametres.put((Integer) a[0], a[1]);
                    } else if ("executeUpdate".equals(m.getName())) {
                        ecrites.add(sql);
                        return 1;
                    }
                    return "getResultList".equals(m.getName()) ? r : p;
                });
    }

    private static TUser operateur() {
        TUser u = new TUser("u");
        u.setLgEMPLACEMENTID(new TEmplacement("9"));
        return u;
    }

    /**
     * Demande du 28/12 : la TVA attendue suit les taux du fichier, sinon ceux des fiches ; elle est exactement celle du
     * fichier quand toutes ses lignes sont reprises, et les fiches annoncees sont celles qui different, une fois.
     */
    @Test
    void laTvaDuFichierPrimeSurCelleDesFiches() throws Exception {
        Random h = new Random(2812L);
        int[] taux = { 0, 9, 18 };
        for (int cas = 0; cas < 3000; cas++) {
            lignes.clear();
            fichier.clear();
            long cumul = 0;
            long ht = 0;
            int differents = 0;
            int n = 1 + h.nextInt(8);
            for (int i = 0; i < n; i++) {
                int q = 1 + h.nextInt(20);
                int prix = 100 + h.nextInt(20_000);
                Integer fiche = h.nextInt(6) == 0 ? null : Integer.valueOf(taux[h.nextInt(3)]);
                Integer lu = h.nextInt(4) == 0 ? null : Integer.valueOf(taux[h.nextInt(3)]);
                lignes.add(new Object[] { "p" + i, q, q, prix, fiche, "Produit " + i });
                if (lu != null) {
                    fichier.add(new Object[] { "p" + i, lu });
                    differents += lu.equals(fiche) ? 0 : 1;
                }
                ht += (long) q * prix;
                cumul += (long) q * prix * (lu != null ? lu : fiche == null ? 0 : fiche);
            }
            JSONObject r = service().attendueCommande("c", null, ht, 0L, operateur());
            assertEquals(Math.round(cumul / 100.0), r.getLong("tvaAttendue"), 1.0, "cas " + cas);
            assertEquals(differents, r.getJSONArray("fiches").length());
            assertFalse(service()
                    .verifierCommande(true, "c", null, (int) ht, 0L, (int) r.getLong("tvaAttendue"), null, operateur())
                    .refusee());
        }
    }

    /** Taux contradictoires pour un produit, ou inconnu de Prestige : la fiche fait foi. */
    @Test
    void unTauxDouteuxLaisseLaFiche() throws Exception {
        lignes.add(new Object[] { "p", 10, 10, 1_000, 18, "P" });
        lignes.add(new Object[] { "q", 10, 10, 1_000, 9, "Q" });
        fichier.add(new Object[] { "p", 0 });
        fichier.add(new Object[] { "p", 18 });
        fichier.add(new Object[] { "q", 7 });
        absentes[0] = 2;
        absentes[1] = 90_000;
        JSONObject r = service().attendueCommande("c", null, 20_000L, 0L, operateur());
        assertEquals(2_700, r.getLong("tvaAttendue"));
        assertEquals(0, r.getJSONArray("fiches").length());
        assertEquals(2, r.getLong("lignesNonReprises"));
        assertEquals(900, r.getLong("tvaNonReprise"));
    }

    /** Un service EJB sans interface n'expose que ses methodes publiques : les autres levent EJBException. */
    @Test
    void lesMethodesAppeleesParLesAutresServicesSontPubliques() {
        List<String> cachees = new ArrayList<>();
        for (Method m : ControleTvaBlService.class.getDeclaredMethods()) {
            if (!m.isSynthetic() && !Modifier.isPrivate(m.getModifiers()) && !Modifier.isPublic(m.getModifiers())) {
                cachees.add(m.getName());
            }
        }
        assertEquals(Collections.singletonList("peutGarder"), cachees);
    }

    /** BLV PharmaML : 12 commandees, 10 livrees dont 2 gratuites, 8 facturees a 10 000 F et 18 %. */
    @Test
    void leBonValorisePharmaMlCompteLesQuantitesFacturees() throws Exception {
        lignes.add(new Object[] { "p", 12, 0, 10_000, 18 });
        /* {produit, facturee, livree} */
        blv.add(new Object[] { "p", 8, 10 });
        JSONObject r = service().attendueCommande("c", "b", 80_000L, 0L, operateur());
        assertEquals(14_400, r.getLong("tvaAttendue"));
        assertFalse(service().verifierCommande(true, "c", "b", 80_000, 0L, 14_400, null, operateur()).refusee());
    }

    @Test
    void refusSeulementSiAnnonceEtActif() throws Exception {
        lignes.add(new Object[] { "p", 10, 0, 1_000, 18 });
        TUser u = operateur();
        assertTrue(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, null, u).refusee());
        assertTrue(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, " x ", u).refusee());
        assertFalse(service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, "sur la facture", u).refusee());
        assertFalse(service().verifierCommande(true, "c", null, 14_500, 4_500L, 1_800, null, u).refusee());
        assertEquals(null, service().verifierCommande(false, "c", null, 10_000, 0L, 9_000, null, u));
        parametre = "0";
        assertEquals(null, service().verifierCommande(true, "c", null, 10_000, 0L, 9_000, null, u));
        assertFalse(service().attendueCommande("c", null, null, null, u).getBoolean("actif"));
    }

    private Object[] bon(String id, long ht, long tva, long cmd, long recu, int taux, Object motif, Object attendue) {
        return new Object[] { id, "G", "N", "2017-06-15", "C", ht, tva, ht + tva, 0, cmd, taux > 0 ? cmd : 0,
                cmd * taux, recu, taux > 0 ? recu : 0, recu * taux, motif, motif == null ? null : "26/12/2026 10:00",
                motif == null ? null : "P", attendue, "2017-06-16 08:30", "S", "u1" };
    }

    /** Point A : une TVA conforme a la creation avec un BLV l'est aussi au recap et a la modification. */
    @Test
    void laTvaAccepteeALaCreationEstConformeAuRecap() throws Exception {
        Random h = new Random(2612L);
        for (int cas = 0; cas < 2000; cas++) {
            lignes.clear();
            blv.clear();
            bons.clear();
            facturees.clear();
            lignesBon.clear();
            long cmd = 0;
            long cmdTva = 0;
            long cmdTaxe = 0;
            long recu = 0;
            long recuTva = 0;
            long recuTaxe = 0;
            long fact = 0;
            long factTva = 0;
            for (int i = 0; i <= h.nextInt(6); i++) {
                int q = 1 + h.nextInt(20);
                int livree = h.nextInt(q + 1);
                int facturee = 1 + h.nextInt(q);
                int prix = 100 + h.nextInt(20_000);
                int taux = h.nextInt(3) * 9;
                lignes.add(new Object[] { "p" + i, q, 0, prix, taux });
                blv.add(new Object[] { "p" + i, facturee, livree });
                facturees.add(new Object[] { "b", "v", "p" + i, facturee });
                lignesBon.add(new Object[] { "b", "p" + i, livree, prix, taux, 0, q });
                factTva += (long) facturee * prix * taux;
                cmd += (long) q * prix;
                cmdTva += (long) q * prix * taux;
                cmdTaxe += taux > 0 ? (long) q * prix : 0;
                recu += (long) livree * prix;
                recuTva += (long) livree * prix * taux;
                recuTaxe += taux > 0 ? (long) livree * prix : 0;
                fact += (long) facturee * prix;
            }
            long ht = cas % 4 == 0 ? cmd : cas % 4 == 1 ? recu : cas % 4 == 2 ? fact : fact + h.nextInt(5000);
            long tva = service().attendueCommande("c", "v", ht, 0L, operateur()).getLong("tvaAttendue");
            if (cas % 4 == 2 && fact != cmd) {
                assertEquals(Math.round(factTva / 100.0), tva, 1, "TVA facturee, cas " + cas);
            }
            Object[] b = bon("b", ht, tva, 0, 0, 0, null, null);
            b[9] = cmd;
            b[10] = cmdTaxe;
            b[11] = cmdTva;
            b[12] = recu;
            b[13] = recuTaxe;
            b[14] = recuTva;
            bons.add(b);
            assertEquals(tva, service().attendueBon("b", ht, operateur()).getLong("tvaAttendue"), "cas " + cas);
            assertEquals(0, service().bonsAVerifier(2017, "9").size(), "cas " + cas);
        }
    }

    /** Point A : deux BLV rattaches au meme bon, ou un produit sur deux lignes, ne comptent pas deux fois. */
    @Test
    void niDeuxBlvNiDeuxLignesNeDoublentLesQuantites() throws Exception {
        bons.add(bon("b", 100_000, 18_000, 200_000, 80_000, 18, null, null));
        facturees.add(new Object[] { "b", "v2", "p", 10 });
        facturees.add(new Object[] { "b", "v1", "p", 10 });
        lignesBon.add(new Object[] { "b", "p", 4, 10_000, 18, 0, 5 });
        lignesBon.add(new Object[] { "b", "p", 4, 10_000, 18, 0, 5 });
        assertEquals(18_000, service().attendueBon("b", 100_000L, operateur()).getLong("tvaAttendue"));
    }

    /** Point B : seuls comptent les produits que la creation garde (produit actif, stock actif de l'operateur). */
    @Test
    void laCommandeNeCompteQueLesProduitsGardesParLeBon() throws Exception {
        service().attendueCommande("c", null, 1000L, 0L, operateur());
        String sql = lues.stream().filter(x -> x.contains("t_order_detail")).findFirst().get();
        assertTrue(sql.contains("f.str_STATUT = 'enable'"), sql);
        assertTrue(sql.contains("EXISTS (SELECT 1 FROM t_famille_stock"), sql);
        assertEquals("9", parametres.get(2));
    }

    /** Point C : TVA changee sans controle : l'ancienne raison est effacee et rendue pour le journal. */
    @Test
    void uneModificationSansControleEffaceLAncienneRaison() throws Exception {
        motifs.add("sur la facture");
        assertEquals("sur la facture", service().modifier("b", null, 5_000, 7_000, operateur()));
        assertEquals(1, ecrites.stream().filter(x -> x.startsWith("DELETE FROM t_bl_tva_controle")).count());
        ecrites.clear();
        assertEquals(null, service().modifier("b", null, 7_000, 7_000, operateur()));
        assertTrue(ecrites.isEmpty());
    }

    /** Point D : la TVA des produits a la saisie est relue par la liste et par l'Excel. */
    @Test
    void laTvaAttendueALaSaisieEstRelue() throws Exception {
        bons.add(bon("a", 100_000, 9_000, 100_000, 0, 18, "sur la facture", 15_000));
        bons.add(bon("b", 100_000, 1_000, 100_000, 0, 18, null, null));
        List<JSONObject> l = service().bonsAVerifier(2017, "9");
        assertEquals("", l.get(0).optString("tvaAttendueSaisie"));
        assertEquals(15_000, l.get(1).optLong("tvaAttendueSaisie"));
        assertEquals("2017-06-16 08:30|S|u1", l.get(0).optString("entreLe") + "|" + l.get(0).optString("entrePar") + "|"
                + l.get(0).optString("entreParId"), "entree du bon, lue par les taches");
        rest.service.dto.GenericExcelDTO x = service().classeur(2017, "9");
        assertTrue(x.getColumns().toString().contains("TVA des produits à la saisie") || java.util.Arrays
                .deepToString(new Object[] { x.getColumns() }).contains("TVA des produits à la saisie"));
    }

    /** Tache gardee : seulement un bon entre, de l'emplacement de l'utilisateur, controle actif (comme la liste). */
    @Test
    void uneTacheNeGardeQueLesBonsDeLEmplacement() throws Exception {
        bons.add(bon("a", 100_000, 1_000, 100_000, 0, 18, null, null));
        JSONObject r = service().garder("a", 1_000L, "Vérifiée", operateur());
        assertTrue(r.optBoolean("success"), r.toString());
        assertEquals(18_000, r.optLong("tvaAttendue"));
        String sql = lues.stream().filter(x -> x.contains("AS produits")).findFirst().get();
        assertTrue(sql.contains("u.lg_EMPLACEMENT_ID = ?2") && sql.contains("b.str_STATUT = 'is_Closed'"), sql);
        bons.clear();
        ecrites.clear();
        assertEquals("Bon introuvable.", service().garder("a", 1_000L, "Vérifiée", operateur()).optString("message"));
        assertTrue(ecrites.isEmpty());
    }

    /** Avec un BLV, les boites livrees (gratuites comprises) ne remplacent jamais les boites facturees. */
    @Test
    void lesBoitesLivreesNeRemplacentPasLesFacturees() throws Exception {
        lignes.add(new Object[] { "p", 20, 0, 10_000, 18 });
        blv.add(new Object[] { "p", 10, 12 });
        bons.add(bon("b", 115_000, 18_000, 200_000, 120_000, 18, null, null));
        facturees.add(new Object[] { "b", "v", "p", 10 });
        lignesBon.add(new Object[] { "b", "p", 12, 10_000, 18, 0, 20 });
        assertEquals(18_000, service().attendueCommande("c", "v", 115_000L, 0L, operateur()).getLong("tvaAttendue"));
        assertEquals(18_000, service().attendueBon("b", 115_000L, operateur()).getLong("tvaAttendue"));
        assertEquals(0, service().bonsAVerifier(2017, "9").size());
    }

    /** Livre non facture : deduit une seule fois, que le BLV l'ait deja exclu (10) ou non (12). */
    @Test
    void leLivreNonFactureNEstDeduitQuUneFois() throws Exception {
        for (int facturee : new int[] { 10, 12 }) {
            bons.clear();
            facturees.clear();
            lignesBon.clear();
            bons.add(bon("b", 100_000, 18_000, 180_000, 120_000, 18, null, null));
            facturees.add(new Object[] { "b", "v", "p", facturee });
            lignesBon.add(new Object[] { "b", "p", 12, 10_000, 18, 2, 20 });
            assertEquals(18_000, service().attendueBon("b", 100_000L, operateur()).getLong("tvaAttendue"),
                    "facturees " + facturee);
        }
    }

    /** Un produit sur deux lignes a deux prix : les boites facturees suivent les quantites de chaque ligne. */
    @Test
    void deuxLignesADeuxPrixGardentChacuneLeurPrix() throws Exception {
        lignes.add(new Object[] { "p", 5, 0, 12_000, 18 });
        lignes.add(new Object[] { "p", 10, 0, 8_000, 18 });
        blv.add(new Object[] { "p", 10, 10 });
        bons.add(bon("b", 100_000, 18_000, 140_000, 140_000, 18, null, null));
        facturees.add(new Object[] { "b", "v", "p", 10 });
        lignesBon.add(new Object[] { "b", "p", 5, 12_000, 18, 0, 5 });
        lignesBon.add(new Object[] { "b", "p", 5, 8_000, 18, 0, 10 });
        assertEquals(18_000, service().attendueCommande("c", "v", 100_000L, 0L, operateur()).getLong("tvaAttendue"));
        assertEquals(18_000, service().attendueBon("b", 100_000L, operateur()).getLong("tvaAttendue"));
    }
}
