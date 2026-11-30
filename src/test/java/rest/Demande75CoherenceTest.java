package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import dal.TPrivilege;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.TreeSet;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.ReceptionMobileService;
import rest.service.inventaire.dto.DetailInventaireDTO;

/**
 * Demande 75 des applications (30/11), regles verifiees sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>comparaisonStockBl : MACHINE pour la seule valeur 1 (espaces autour admis), THEORIQUE pour toute autre (absente,
 * vide, 0, 2, 10, -1, texte) ;</li>
 * <li>droits de la connexion : exactement creerInventaire, voirStockTheorique, voirDejaCompte, cumulQuantite ; chaque
 * droit vrai si et seulement si le profil porte le privilege (casse indifferente), cumulQuantite = parametre ;</li>
 * <li>ligne d'inventaire : sans masquage, stock theorique et quantite deja comptee inchanges ; masques, nuls (donc
 * absents du JSON), chacun selon son droit, les autres champs intacts.</li>
 * </ul>
 */
class Demande75CoherenceTest {

    private static final Random R = new Random(75_3011L);

    @Test
    void comparaisonStockBl() {
        assertEquals("THEORIQUE", ReceptionMobileService.comparaisonStockBl(null));
        assertEquals("THEORIQUE", ReceptionMobileService.comparaisonStockBl(""));
        assertEquals("THEORIQUE", ReceptionMobileService.comparaisonStockBl("0"));
        assertEquals("MACHINE", ReceptionMobileService.comparaisonStockBl("1"));
        assertEquals("MACHINE", ReceptionMobileService.comparaisonStockBl(" 1 "));
        assertEquals("THEORIQUE", ReceptionMobileService.comparaisonStockBl("01"));
        assertEquals("THEORIQUE", ReceptionMobileService.comparaisonStockBl("MACHINE"));
        String alphabet = "0123456789 -abcMX";
        int machines = 0;
        for (int i = 0; i < 20_000; i++) {
            StringBuilder b = new StringBuilder();
            for (int k = R.nextInt(4); k > 0; k--) {
                b.append(alphabet.charAt(R.nextInt(alphabet.length())));
            }
            String v = b.toString();
            String attendu = "1".equals(v.trim()) ? "MACHINE" : "THEORIQUE";
            machines += "MACHINE".equals(attendu) ? 1 : 0;
            assertEquals(attendu, ReceptionMobileService.comparaisonStockBl(v), "valeur « " + v + " »");
        }
        assertEquals(true, machines > 10, "le tirage doit contenir des 1 : " + machines);
    }

    private static TPrivilege privilege(String nom) {
        TPrivilege p = new TPrivilege(nom + "-id");
        p.setStrNAME(nom);
        return p;
    }

    @Test
    void droitsDeLaConnexion() {
        String[] noms = { "P_CREER_INVENTAIRE", "P_INVENTAIRE_VOIR_STOCK_THEORIQUE", "P_INVENTAIRE_VOIR_DEJA_COMPTE",
                "P_SM_INVENTAIRE", "P_SHOW_INVENTAIRE", "P_BL_MODIFIER_POINTAGE" };
        for (int i = 0; i < 10_000; i++) {
            List<TPrivilege> l = new ArrayList<>();
            boolean[] a = new boolean[noms.length];
            for (int k = 0; k < noms.length; k++) {
                a[k] = R.nextBoolean();
                if (a[k]) {
                    String n = R.nextInt(5) == 0 ? noms[k].toLowerCase() : noms[k];
                    l.add(privilege(n));
                    if (R.nextInt(4) == 0) {
                        l.add(privilege(n)); // privilege recu par deux chemins
                    }
                }
            }
            java.util.Collections.shuffle(l, R);
            boolean cumul = R.nextBoolean();
            JSONObject d = AccountResource.droitsInventaire(l, cumul);
            assertEquals("[creerInventaire, cumulQuantite, voirDejaCompte, voirStockTheorique]",
                    new TreeSet<>(d.keySet()).toString());
            assertEquals(a[0], d.getBoolean("creerInventaire"), d.toString());
            assertEquals(a[1], d.getBoolean("voirStockTheorique"), d.toString());
            assertEquals(a[2], d.getBoolean("voirDejaCompte"), d.toString());
            assertEquals(cumul, d.getBoolean("cumulQuantite"), d.toString());
        }
        JSONObject vide = AccountResource.droitsInventaire(new ArrayList<>(), false);
        assertEquals(false, vide.getBoolean("voirStockTheorique") || vide.getBoolean("voirDejaCompte")
                || vide.getBoolean("creerInventaire") || vide.getBoolean("cumulQuantite"));
    }

    @Test
    void masquageDesLignes() {
        for (int i = 0; i < 20_000; i++) {
            long id = 1 + R.nextInt(1_000_000);
            int initiale = R.nextInt(5) == 0 ? 0 : R.nextInt(3000) - (R.nextInt(10) == 0 ? 50 : 0);
            int saisie = R.nextInt(5) == 0 ? 0 : R.nextInt(3000);
            int achat = R.nextInt(100_000), uni = R.nextInt(150_000);
            boolean compte = R.nextBoolean();
            DetailInventaireDTO l = new DetailInventaireDTO(id, "P" + i, "CIP" + i, achat, uni, initiale, saisie,
                    compte);
            assertEquals(Integer.valueOf(initiale), l.getQuantiteInitiale());
            assertEquals(Integer.valueOf(saisie), l.getQuantiteSaisie());
            boolean ms = R.nextBoolean(), mc = R.nextBoolean();
            l.masquer(ms, mc);
            if (ms) {
                assertNull(l.getQuantiteInitiale());
            } else {
                assertEquals(Integer.valueOf(initiale), l.getQuantiteInitiale());
            }
            if (mc) {
                assertNull(l.getQuantiteSaisie());
            } else {
                assertEquals(Integer.valueOf(saisie), l.getQuantiteSaisie());
            }
            assertEquals(Long.valueOf(id), l.getId());
            assertEquals("CIP" + i, l.getProduitCip());
            assertEquals(achat, l.getProduitPrixAchat());
            assertEquals(uni, l.getProduitPrixUni());
            assertEquals(compte, l.isBoolInventaire());
            /* le masquage se defait si les droits sont rendus (meme objet relu) */
            l.masquer(false, false);
            assertEquals(Integer.valueOf(initiale), l.getQuantiteInitiale());
            assertEquals(Integer.valueOf(saisie), l.getQuantiteSaisie());
        }
    }
}
