package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Coherence de la valorisation quand un produit a plusieurs lignes de reserve actives (defaut constate a ferke le 12/12
 * : trois lignes de reserve actives pour un meme produit et un meme emplacement, sous-requete a plusieurs lignes,
 * erreur 500 sur l'edition).
 *
 * <p>
 * Les expressions SQL du serveur ({@link ProduitServiceImpl#qtyExpr} pour l'edition,
 * {@link ProduitServiceImpl#RESERVE_ACTIVE_MAX} pour l'ecran) sont jouees telles quelles sur la copie locale de la base
 * (DB_TEST, jamais une base de production), sur des produits tires au hasard avec une graine fixe : de 0 a 4 lignes de
 * reserve, actives ou desactivees, doublons de quantites egales ou differentes, lignes sur un autre emplacement, rayon
 * negatif, nul ou positif. Tout est ecrit dans une transaction annulee a la fin : la base ressort intacte.
 * </p>
 *
 * Regles verifiees pour chaque produit et pour les totaux :
 * <ul>
 * <li>aucune erreur SQL, quel que soit le nombre de lignes actives (l'ancienne sous-requete echouait des la seconde)
 * ;</li>
 * <li>reserve = plus grande ligne active de l'emplacement, 0 sans ligne ; jamais la somme ; une ligne desactivee ou
 * d'un autre emplacement ne compte pas ;</li>
 * <li>total = rayon + reserve ;</li>
 * <li>reserve de l'ecran (jointure sur RESERVE_ACTIVE_MAX) = reserve de l'edition, produit par produit et en valeur
 * d'achat et de vente totale ;</li>
 * <li>somme des valeurs par produit = valeur du groupe (SUM du serveur).</li>
 * </ul>
 */
class ValorisationReserveDoublonsCoherenceTest {

    private static final long GRAINE = 20261213L;
    private static final int PRODUITS = 400;
    private static final String MARQUE = "ZZE2E-VRDC-";

    private static Path options() {
        return Paths.get(System.getProperty("user.home"), ".prestige-e2e.cnf");
    }

    private static String base() {
        String b = System.getenv("DB_TEST");
        return b == null || b.isBlank() || !Files.isRegularFile(options()) ? null : b.trim();
    }

    private static Connection connexion(String base) throws Exception {
        Map<String, String> o = new HashMap<>();
        for (String l : Files.readAllLines(options(), StandardCharsets.UTF_8)) {
            int i = l.indexOf('=');
            if (i > 0) {
                o.put(l.substring(0, i).trim(), l.substring(i + 1).trim().replaceAll("^['\"]|['\"]$", ""));
            }
        }
        String url = "jdbc:mysql://" + o.getOrDefault("host", "127.0.0.1") + ":" + o.getOrDefault("port", "3306") + "/"
                + base + "?useUnicode=true&characterEncoding=UTF-8&useSSL=false";
        return DriverManager.getConnection(url, o.get("user"), o.get("password"));
    }

    /** Une ligne de reserve tiree au hasard. */
    private static final class Ligne {
        final int n;
        final boolean active;
        final boolean autreEmplacement;

        Ligne(int n, boolean active, boolean autreEmplacement) {
            this.n = n;
            this.active = active;
            this.autreEmplacement = autreEmplacement;
        }
    }

    private static final class Produit {
        final String id;
        final int rayon, paf, prix;
        final List<Ligne> lignes = new ArrayList<>();

        Produit(int i, Random r) {
            id = MARQUE + i;
            rayon = r.nextInt(10) == 0 ? -r.nextInt(5) : r.nextInt(60);
            paf = 50 + r.nextInt(5000);
            prix = paf + r.nextInt(3000);
            int nb = r.nextInt(5); // 0 a 4 lignes
            for (int k = 0; k < nb; k++) {
                // un doublon sur trois reprend la quantite de la ligne precedente (doublon identique, cas de ferke a 0)
                int n = k > 0 && r.nextInt(3) == 0 ? lignes.get(k - 1).n : (r.nextInt(4) == 0 ? 0 : r.nextInt(80));
                lignes.add(new Ligne(n, r.nextInt(6) != 0, r.nextInt(8) == 0));
            }
        }

        /** Regle attendue : la plus grande ligne active de l'emplacement, 0 sans ligne. */
        int reserve() {
            return lignes.stream().filter(l -> l.active && !l.autreEmplacement).mapToInt(l -> l.n).max().orElse(0);
        }

        int sommeActives() {
            return lignes.stream().filter(l -> l.active && !l.autreEmplacement).mapToInt(l -> l.n).sum();
        }

        long activesEmplacement() {
            return lignes.stream().filter(l -> l.active && !l.autreEmplacement).count();
        }
    }

    @Test
    void reserveEgaleALaPlusGrandeLigneActiveEtTotalEgalRayonPlusReserve() throws Exception {
        String base = base();
        assumeTrue(base != null, "DB_TEST et ~/.prestige-e2e.cnf requis (copie locale de la base)");
        Random r = new Random(GRAINE);
        List<Produit> produits = new ArrayList<>();
        for (int i = 0; i < PRODUITS; i++) {
            produits.add(new Produit(i, r));
        }
        try (Connection cx = connexion(base)) {
            cx.setAutoCommit(false);
            try {
                String empl = "1";
                // un second emplacement, cree dans la transaction (copie de l'emplacement 1, annulee a la fin)
                String autre = MARQUE + "EMPL";
                try (Statement st = cx.createStatement()) {
                    st.execute(
                            "CREATE TEMPORARY TABLE zz_vrdc_e AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1'");
                    st.execute("UPDATE zz_vrdc_e SET lg_EMPLACEMENT_ID = '" + autre
                            + "', str_NAME = 'ZZE2E', str_DESCRIPTION = 'ZZE2E'");
                    st.execute("INSERT INTO t_emplacement SELECT * FROM zz_vrdc_e");
                }
                String modele = valeur(cx,
                        "SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
                poser(cx, produits, modele, empl, autre);

                // 1. edition : expressions du serveur, produit par produit
                Map<String, int[]> edition = new HashMap<>();
                String sql = "SELECT o.lg_FAMILLE_ID, " + ProduitServiceImpl.qtyExpr("1") + ", "
                        + ProduitServiceImpl.qtyExpr("2") + ", " + ProduitServiceImpl.qtyExpr("0")
                        + " FROM t_famille o, t_famille_stock s WHERE o.lg_FAMILLE_ID = s.lg_FAMILLE_ID"
                        + " AND s.lg_EMPLACEMENT_ID = ? AND o.lg_FAMILLE_ID LIKE '" + MARQUE + "%'";
                try (PreparedStatement ps = cx.prepareStatement(sql)) {
                    ps.setString(1, empl);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            edition.put(rs.getString(1), new int[] { rs.getInt(2), rs.getInt(3), rs.getInt(4) });
                        }
                    }
                }
                // 2. ecran : jointure sur la reserve active MAX (meme fragment que le serveur)
                Map<String, Integer> ecran = new HashMap<>();
                String sqlEcran = "SELECT o.lg_FAMILLE_ID, tsf.int_NUMBER FROM t_famille o, "
                        + ProduitServiceImpl.RESERVE_ACTIVE_MAX.replace(":emplacementId", "?")
                        + " tsf WHERE o.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID AND o.lg_FAMILLE_ID LIKE '" + MARQUE + "%'";
                try (PreparedStatement ps = cx.prepareStatement(sqlEcran)) {
                    ps.setString(1, empl);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            assertTrue(ecran.put(rs.getString(1), rs.getInt(2)) == null,
                                    "ecran : une seule ligne par produit (" + rs.getString(1) + ")");
                        }
                    }
                }

                assertEquals(PRODUITS, edition.size(), "edition : une ligne par produit");
                long achatAttendu = 0, venteAttendue = 0, achatEcran = 0, venteEcran = 0;
                int doublons = 0, doublonsDifferents = 0, ignores = 0;
                for (Produit p : produits) {
                    int[] e = edition.get(p.id);
                    int reserve = p.reserve();
                    String cas = p.id + " rayon " + p.rayon + " lignes " + p.lignes.size();
                    assertEquals(p.rayon, e[0], "rayon " + cas);
                    assertEquals(reserve, e[1], "reserve = plus grande ligne active " + cas);
                    assertEquals(e[0] + e[1], e[2], "total = rayon + reserve " + cas);
                    assertTrue(e[1] <= Math.max(0, p.sommeActives()), "reserve jamais au-dela de la somme " + cas);
                    if (p.activesEmplacement() > 0) {
                        assertEquals(Integer.valueOf(reserve), ecran.get(p.id), "ecran = edition " + cas);
                        achatEcran += (long) p.paf * ecran.get(p.id);
                        venteEcran += (long) p.prix * ecran.get(p.id);
                    } else {
                        assertTrue(!ecran.containsKey(p.id) || ecran.get(p.id) == 0,
                                "sans ligne active : rien a l'ecran " + cas);
                    }
                    achatAttendu += (long) p.paf * reserve;
                    venteAttendue += (long) p.prix * reserve;
                    if (p.activesEmplacement() > 1) {
                        doublons++;
                        if (p.sommeActives() != reserve) {
                            doublonsDifferents++;
                        }
                    }
                    if (p.lignes.stream().anyMatch(l -> !l.active || l.autreEmplacement)) {
                        ignores++;
                    }
                }
                assertEquals(achatAttendu, achatEcran, "valeur d'achat de la reserve : ecran = edition");
                assertEquals(venteAttendue, venteEcran, "valeur de vente de la reserve : ecran = edition");

                // 3. somme des produits = valeur du groupe calculee par le serveur (SUM sur l'expression)
                String sqlGroupe = "SELECT SUM(o.int_PAF * " + ProduitServiceImpl.qtyExpr("2") + "), SUM(o.int_PRICE * "
                        + ProduitServiceImpl.qtyExpr("0") + "), SUM(" + ProduitServiceImpl.qtyExpr("0")
                        + ") FROM t_famille o, t_famille_stock s WHERE o.lg_FAMILLE_ID = s.lg_FAMILLE_ID"
                        + " AND s.lg_EMPLACEMENT_ID = ? AND o.lg_FAMILLE_ID LIKE '" + MARQUE + "%'";
                try (PreparedStatement ps = cx.prepareStatement(sqlGroupe)) {
                    ps.setString(1, empl);
                    try (ResultSet rs = ps.executeQuery()) {
                        rs.next();
                        assertEquals(achatAttendu, rs.getLong(1),
                                "groupe : valeur d'achat de la reserve = somme des produits");
                        long venteTotale = produits.stream().mapToLong(p -> (long) p.prix * (p.rayon + p.reserve()))
                                .sum();
                        assertEquals(venteTotale, rs.getLong(2),
                                "groupe : valeur de vente du total = somme des produits");
                        assertEquals(produits.stream().mapToLong(p -> p.rayon + p.reserve()).sum(), rs.getLong(3),
                                "groupe : quantite totale = somme des produits");
                    }
                }
                // le tirage couvre bien les cas : doublons (dont de quantites differentes), lignes ignorees
                assertTrue(doublons > 30 && doublonsDifferents > 10 && ignores > 30, "cas varies : doublons " + doublons
                        + ", differents " + doublonsDifferents + ", ignores " + ignores);
            } finally {
                cx.rollback();
            }
            try (Statement st = cx.createStatement(); ResultSet rs = st
                    .executeQuery("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '" + MARQUE + "%'")) {
                rs.next();
                assertEquals(0, rs.getInt(1), "rien ne reste en base");
            }
        }
    }

    private static String valeur(Connection cx, String sql) throws Exception {
        try (Statement st = cx.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private static void poser(Connection cx, List<Produit> produits, String modele, String empl, String autre)
            throws Exception {
        try (Statement st = cx.createStatement()) {
            st.execute(
                    "CREATE TEMPORARY TABLE zz_vrdc AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '" + modele + "'");
        }
        try (PreparedStatement maj = cx
                .prepareStatement("UPDATE zz_vrdc SET lg_FAMILLE_ID = ?, int_CIP = ?, int_EAN13 = NULL,"
                        + " str_NAME = ?, str_DESCRIPTION = ?, int_PAF = ?, int_PRICE = ?, str_STATUT = 'enable', lg_FAMILLE_PARENT_ID = ''");
                PreparedStatement ins = cx.prepareStatement("INSERT INTO t_famille SELECT * FROM zz_vrdc");
                PreparedStatement stock = cx
                        .prepareStatement("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID,"
                                + " int_NUMBER, int_NUMBER_AVAILABLE, lg_EMPLACEMENT_ID, str_STATUT, dt_UPDATED) VALUES (?, ?, ?, ?, ?, 'enable', NOW())");
                PreparedStatement res = cx
                        .prepareStatement("INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID,"
                                + " lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED,"
                                + " str_STATUT, int_NUMBER) VALUES (?, ?, '2', ?, 'ZZE2E', 'ZZE2E', NOW(), NOW(), ?, ?)")) {
            int i = 0;
            for (Produit p : produits) {
                maj.setString(1, p.id);
                maj.setString(2, "99" + String.format("%05d", i++));
                maj.setString(3, "ZZE2E VRDC " + p.id);
                maj.setString(4, "ZZE2E VRDC " + p.id);
                maj.setInt(5, p.paf);
                maj.setInt(6, p.prix);
                maj.executeUpdate();
                ins.executeUpdate();
                stock.setString(1, p.id + "-S");
                stock.setString(2, p.id);
                stock.setInt(3, p.rayon);
                stock.setInt(4, p.rayon);
                stock.setString(5, empl);
                stock.executeUpdate();
                int k = 0;
                for (Ligne l : p.lignes) {
                    res.setString(1, p.id + "-R" + k++);
                    res.setString(2, p.id);
                    res.setString(3, l.autreEmplacement ? autre : empl);
                    res.setString(4, l.active ? "enable" : "disable");
                    res.setInt(5, l.n);
                    res.addBatch();
                }
            }
            res.executeBatch();
        }
    }
}
