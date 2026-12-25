package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;

import bll.entity.EntityData;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Audit du 24/12 : les organismes factures sont ceux de la liste affichee, recherche comprise. */
class FactureParNomTest {

    private static EntityData organisme(String nom) {
        EntityData e = new EntityData();
        e.setStr_value1(nom);
        return e;
    }

    @Test
    void seulsLesNomsQuiContiennentLeTexte() {
        Random r = new Random(20261224L);
        String[] mots = { "Alpha", "BETA", "gamma", "Santé", "Mutuelle" };
        for (int i = 0; i < 2000; i++) {
            List<EntityData> l = new ArrayList<>();
            for (int n = r.nextInt(12); n > 0; n--) {
                l.add(organisme(
                        r.nextInt(10) == 0 ? null : mots[r.nextInt(5)] + " " + mots[r.nextInt(5)] + r.nextInt(3)));
            }
            String t = mots[r.nextInt(5)];
            t = r.nextBoolean() ? t.toLowerCase() : t.toUpperCase();
            String cherche = t.toLowerCase();
            long attendu = l.stream().map(EntityData::getStr_value1)
                    .filter(x -> x != null && x.toLowerCase().contains(cherche)).count();
            assertEquals(attendu, FactureTiersPayantRessource.parNom(l, t).size());
            assertSame(l, FactureTiersPayantRessource.parNom(l, ""));
            assertSame(l, FactureTiersPayantRessource.parNom(l, null));
        }
    }
}
