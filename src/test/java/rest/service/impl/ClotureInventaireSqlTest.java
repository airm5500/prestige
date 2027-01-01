package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;

/**
 * Les ordres de la cloture d'inventaire (13/09) ne touchent que les lignes retenues avec ecart, sauf l'historique qui
 * garde une ligne par ligne retenue, et reprennent les tables de la procedure stockee.
 */
public class ClotureInventaireSqlTest {

    @Test
    public void seulesLesLignesAvecEcartSontTouchees() {
        for (String sql : new String[] { ClotureInventaireSql.STOCK_RAYON, ClotureInventaireSql.STOCK_PAR_TYPE,
                ClotureInventaireSql.DERNIER_INVENTAIRE, ClotureInventaireSql.MOUVEMENT_CUMUL,
                ClotureInventaireSql.MOUVEMENT_CREATION, ClotureInventaireSql.INSTANTANE_MAJ,
                ClotureInventaireSql.INSTANTANE_CREATION, ClotureInventaireSql.LIGNES_CLOTUREES }) {
            assertTrue(sql.contains("i.int_NUMBER <> i.int_NUMBER_INIT"), sql);
            assertTrue(sql.contains("i.bool_INVENTAIRE = 1"), sql);
            assertTrue(sql.contains(":inventaire"), sql);
        }
        assertFalse(ClotureInventaireSql.HISTORIQUE.contains("<>"), "l historique garde toutes les lignes retenues");
        assertTrue(ClotureInventaireSql.HISTORIQUE.contains("'04'"), "type de mouvement inventaire");
    }

    /** Analyse Leana du 11/12 : la cloture d'un inventaire de reserve laisse un mouvement de reserve. */
    @Test
    public void inventaireDeReserveTrace() {
        String sql = ClotureInventaireSql.MOUVEMENT_RESERVE;
        assertTrue(sql.startsWith("INSERT INTO t_mouvement_reserve"), sql);
        assertTrue(sql.contains("i.int_NUMBER <> i.int_NUMBER_INIT") && sql.contains("i.bool_INVENTAIRE = 1"), sql);
        assertTrue(sql.contains("'AJUSTEMENT'") && sql.contains("'INVENTAIRE'"), sql);
        assertTrue(sql.contains("t.lg_TYPE_STOCK_ID = '2'") && sql.contains("t.str_STATUT = 'enable'"), sql);
        assertTrue(sql.contains("i.int_NUMBER <> IFNULL(t.int_NUMBER, 0)"), "rien si la reserve ne change pas");
        assertFalse(sql.contains(" : "), "pas de deux-points isole : lu comme un parametre nomme");
        String verrou = ClotureInventaireSql.VERROU_RESERVE;
        assertTrue(verrou.endsWith("FOR UPDATE") && verrou.contains("t.lg_TYPE_STOCK_ID = '2'"), verrou);
        assertTrue(verrou.contains("i.int_NUMBER <> i.int_NUMBER_INIT") && verrou.contains(":emplacement"), verrou);
    }

    /** 01/01 : la cloture verrouille comme la vente, sinon l'une des deux est interrompue (erreur 1213). */
    @Test
    public void verrouDesProduitsDansLOrdreDeLaVente() {
        String v = ClotureInventaireSql.VERROU_PRODUITS;
        assertTrue(v.endsWith("FOR UPDATE"), v);
        assertTrue(v.startsWith("SELECT STRAIGHT_JOIN") && v.contains("COUNT(s."),
                "sinon MariaDB reordonne ou retire une table : " + v);
        int fiche = v.indexOf("JOIN t_famille f"), stock = v.indexOf("JOIN t_famille_stock");
        assertTrue(fiche > 0 && fiche < stock, "fiche, puis stock : " + v);
        assertFalse(v.contains("t_type_stock_famille"), "la reserve est prise avant, a part : " + v);
        assertTrue(v.contains("ORDER BY BINARY i.lg_FAMILLE_ID") && v.contains("LIMIT"), "tri garde : " + v);
        assertTrue(v.contains("WHERE i.lg_INVENTAIRE_ID = :inventaire AND i.bool_INVENTAIRE = 1 ORDER"),
                "fiche de toutes les lignes retenues : " + v);
        assertTrue(v.contains("IF(i.int_NUMBER <> i.int_NUMBER_INIT OR i.int_MAJ_QTE IS NOT NULL"),
                "stock des seules lignes que la cloture ecrit : " + v);
        String r = ClotureInventaireSql.VERROU_RESERVE_MAJ;
        assertTrue(r.endsWith("FOR UPDATE") && r.contains("t.lg_TYPE_STOCK_ID = '2'") && r.contains("LIMIT"), r);
        assertTrue(r.contains("i.int_MAJ_QTE IS NOT NULL") && r.contains(":emplacement"), r);
    }

    @Test
    public void tablesDeLaProcedureStockee() {
        assertTrue(ClotureInventaireSql.STOCK_PAR_TYPE.contains("t_type_stock_famille"));
        assertTrue(ClotureInventaireSql.DERNIER_INVENTAIRE.contains("dt_LAST_INVENTAIRE"));
        assertTrue(ClotureInventaireSql.MOUVEMENT_CUMUL.contains("m.int_NUMBER = m.int_NUMBER + i.int_NUMBER"));
        assertTrue(ClotureInventaireSql.MOUVEMENT_CREATION.contains("'INVENTAIRE'"));
        assertTrue(ClotureInventaireSql.INSTANTANE_MAJ.contains("m.int_STOCK_JOUR = i.int_NUMBER"));
        assertTrue(ClotureInventaireSql.INSTANTANE_CREATION.contains("i.int_NUMBER, i.int_NUMBER_INIT"));
        assertEquals("1", ClotureInventaireSql.typeStockRayon("1"));
        assertEquals("3", ClotureInventaireSql.typeStockRayon("2"));
    }
}
