package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.EntreeStockDetailFiltre;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** Audit du 24/12 : regles des filtres reprises des anciennes pages, verifiees sans base. */
class FiltresJspRestCoherenceTest {

    @Test
    void lignesDUnBonLesFiltresSeCombinent() {
        for (EntreeStockDetailFiltre f : new EntreeStockDetailFiltre[] { null, EntreeStockDetailFiltre.ALL,
                EntreeStockDetailFiltre.PRIX, EntreeStockDetailFiltre.QTEZERO }) {
            for (boolean controle : new boolean[] { false, true }) {
                String c = OrderServiceImpl.conditionFiltreLignes(f, controle);
                boolean prix = f == EntreeStockDetailFiltre.PRIX;
                assertEquals(prix || f == EntreeStockDetailFiltre.QTEZERO, c.contains("intQTERECUE = 0"), c);
                assertEquals(prix, c.contains("intPRIXVENTE <>"), c);
                assertEquals(controle, c.contains("boolCHECKEXPIRATIONDATE=TRUE"), c);
            }
        }
    }

    /** Un parametre numerote facultatif laisse un trou quand un autre manque : la requete est alors refusee. */
    @Test
    void bonsParOrganismeFiltresFacultatifsNommes() {
        Pattern numerote = Pattern.compile("\\?\\d+");
        for (String sql : new String[] { ListDesBonServiceImpl.RAPPORT_SQL_LIKE,
                ListDesBonServiceImpl.TIERS_PAYANT_ID }) {
            Matcher m = numerote.matcher(sql);
            assertFalse(m.find(), sql);
        }
        for (String colonne : new String[] { "str_REF_BON", "str_NUMERO_SECURITE_SOCIAL", "tp.str_NAME",
                "clt.`str_FIRST_NAME` LIKE", "clt.`str_LAST_NAME` LIKE", "p.`str_FIRST_NAME_CUSTOMER` LIKE",
                "ayd.`str_FIRST_NAME` LIKE", "p.`str_REF` LIKE", "p.`str_REF_TICKET`" }) {
            assertTrue(ListDesBonServiceImpl.RAPPORT_SQL_LIKE.contains(colonne), colonne);
        }
    }

    /** Le produit se cherche dans une sous-requete : les totaux de la commande ou de la suggestion restent entiers. */
    @Test
    void rechercheParProduitDansUneSousRequete() {
        for (String sql : new String[] { OrderServiceImpl.RECHERCHE_COMMANDE, SuggestionImpl.RECHERCHE_SUGGESTION }) {
            assertTrue(sql.contains("EXISTS (SELECT 1"), sql);
            assertTrue(sql.toLowerCase().contains("int_ean13"), sql);
        }
    }

    @Test
    void pilotageTousVautSansFiltre() {
        String sans = new PilotageService.Filtres(null, null, null).cle();
        for (String v : new String[] { "", "  ", "ALL", " ALL " }) {
            PilotageService.Filtres f = new PilotageService.Filtres(v, v, v);
            assertEquals(sans, f.cle());
            assertFalse(f.surLignes());
            assertFalse(f.actif());
        }
        assertTrue(new PilotageService.Filtres("ALL", "12", "ALL").surLignes());
        assertEquals("12", new PilotageService.Filtres("ALL", "12", "ALL").familleId);
    }
}
