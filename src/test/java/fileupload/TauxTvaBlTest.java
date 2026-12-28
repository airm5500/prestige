package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Taux de TVA du fichier d'un BL importe (demande du 28/12). */
class TauxTvaBlTest {

    @Test
    void tauxGardePourUneLignePayeeSeulement() {
        assertEquals(18, TauxTvaBl.aGarder("18.0", 2, 1_000));
        assertEquals(0, TauxTvaBl.aGarder("0", 2, 1_000));
        assertEquals(9, TauxTvaBl.aGarder("9", 2, null));
        assertNull(TauxTvaBl.aGarder("0", 0, 1_000));
        assertNull(TauxTvaBl.aGarder("0", 2, 0));
        assertNull(TauxTvaBl.aGarder("", 2, 1_000));
        assertNull(TauxTvaBl.aGarder("18.5", 2, 1_000));
        assertNull(TauxTvaBl.aGarder(null, 2, 1_000));
    }

    @Test
    void unProduitAuxTauxContradictoiresNEnAAucun() {
        assertEquals(Map.of("b", 18, "c", 0),
                TauxTvaBl.retenus(
                        List.of(new Object[] { "a", 0 }, new Object[] { "a", 18 }, new Object[] { "a", 0 },
                                new Object[] { "b", 18 }, new Object[] { "c", 0 }, new Object[] { "d", 7 }),
                        Set.of(0, 9, 18)));
    }
}
