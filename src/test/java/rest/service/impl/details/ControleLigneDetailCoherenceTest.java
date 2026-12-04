package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.EnumMap;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.details.ControleLigneDetail.Boite;
import rest.service.impl.details.ControleLigneDetail.Demande;
import rest.service.impl.details.ControleLigneDetail.Etat;
import rest.service.impl.details.ControleLigneDetail.Resultat;

/**
 * Gestion des details, lot 2 : controle d'une ligne du panier, sur 40 000 lignes tirees au hasard (graine fixe). Regles
 * : une ligne est PRETE si et seulement si aucune cause de blocage ne s'applique ; une ligne bloquee ne porte aucune
 * valeur a ecrire et toujours un message ; une ligne prete porte exactement les valeurs du calcul (PAF partie entiere,
 * prix propose aux 5 F superieurs, prix final = prix saisi ou propose, seuil NULL = 0) ; prix final >= PAF detail ;
 * l'alerte « multiple de 5 » ne bloque jamais.
 */
class ControleLigneDetailCoherenceTest {

    @Test
    void quaranteMilleLignes() {
        Random r = new Random(20261204L);
        Map<Etat, Integer> vus = new EnumMap<>(Etat.class);
        int alertes = 0;
        for (int i = 0; i < 40_000; i++) {
            Boite b = tirerBoite(r);
            Demande d = tirerDemande(r, b);
            boolean cipPris = r.nextInt(20) == 0;
            boolean doublon = r.nextInt(25) == 0;
            Resultat res = ControleLigneDetail.controler(d, b, cipPris, doublon);
            String cas = "cas " + i + " (" + res.etat + ")";
            vus.merge(res.etat, 1, Integer::sum);

            Etat attendu = attendu(d, b, cipPris, doublon);
            assertEquals(attendu, res.etat, cas + " : " + res.message);
            if (res.etat != Etat.PRET) {
                assertFalse(res.message.isEmpty(), cas + " : message");
                assertNull(res.prixFinal, cas + " : rien a ecrire");
                continue;
            }
            assertEquals(CalculPrixDetail.pafDetail(b.paf, d.contenance), res.pafDetail, cas);
            assertEquals(CalculPrixDetail.prixPropose(b.prix, d.contenance), res.prixPropose, cas);
            assertEquals(d.prixVente == null ? res.prixPropose : d.prixVente, res.prixFinal, cas);
            assertEquals(d.seuil == null ? 0 : d.seuil.intValue(), res.seuil, cas);
            assertTrue(res.prixFinal >= res.pafDetail, cas);
            assertEquals(res.prixFinal % 5 != 0, res.alerteMultipleDeCinq, cas);
            alertes += res.alerteMultipleDeCinq ? 1 : 0;
        }
        for (Etat e : new Etat[] { Etat.PRET, Etat.DOUBLON, Etat.BOITE_INTROUVABLE, Etat.DEJA_DETAIL, Etat.EXISTANT,
                Etat.DETAIL_DESACTIVE, Etat.DONNEE_MANQUANTE, Etat.CONTENANCE_INVALIDE, Etat.PRIX_INVALIDE,
                Etat.SEUIL_INVALIDE, Etat.PRIX_SOURCE_CHANGE, Etat.CIP_PRIS, Etat.NOM_TROP_LONG }) {
            assertTrue(vus.getOrDefault(e, 0) > 20, "jeu varie : " + e + " vu " + vus.get(e) + " fois " + vus);
        }
        assertTrue(alertes > 200, "alertes multiple de 5 : " + alertes);
    }

    /** Regles du cahier, ecrites independamment de l'ordre du code controle. */
    private static Etat attendu(Demande d, Boite b, boolean cipPris, boolean doublon) {
        if (doublon) {
            return Etat.DOUBLON;
        }
        if (b == null || !b.active) {
            return Etat.BOITE_INTROUVABLE;
        }
        if (b.estDetail) {
            return Etat.DEJA_DETAIL;
        }
        if (b.aDetailActif) {
            return Etat.EXISTANT;
        }
        if (b.marqueDetailExistant) {
            return Etat.DETAIL_DESACTIVE;
        }
        if (b.cip == null || b.cip.trim().isEmpty() || b.paf == null || b.paf < 0 || b.prix == null || b.prix < 1) {
            return Etat.DONNEE_MANQUANTE;
        }
        if (d.contenance == null || d.contenance < 2 || d.contenance > CalculPrixDetail.CONTENANCE_MAX) {
            return Etat.CONTENANCE_INVALIDE;
        }
        if ((d.pafBoiteVu != null && !d.pafBoiteVu.equals(b.paf))
                || (d.prixBoiteVu != null && !d.prixBoiteVu.equals(b.prix))) {
            return Etat.PRIX_SOURCE_CHANGE;
        }
        if (d.seuil != null && (d.seuil < 0 || d.seuil > SeuilDetail.MAX)) {
            return Etat.SEUIL_INVALIDE;
        }
        int pafDet = b.paf / d.contenance;
        int prix = d.prixVente != null ? d.prixVente : (int) (Math.ceil(b.prix / (5.0 * d.contenance) - 1e-12) * 5); // controle
                                                                                                                     // independant,
                                                                                                                     // petits
                                                                                                                     // nombres
        if (prix < 1 || prix > CalculPrixDetail.PRIX_MAX || prix < pafDet) {
            return Etat.PRIX_INVALIDE;
        }
        if ((b.cip.trim() + "D").length() > ControleLigneDetail.CIP_MAX) {
            return Etat.DONNEE_MANQUANTE;
        }
        if (cipPris) {
            return Etat.CIP_PRIS;
        }
        if (b.nomDetail().length() > ControleLigneDetail.NOM_MAX) {
            return Etat.NOM_TROP_LONG;
        }
        return Etat.PRET;
    }

    private static Boite tirerBoite(Random r) {
        if (r.nextInt(40) == 0) {
            return null;
        }
        String cip = r.nextInt(60) == 0 ? (r.nextBoolean() ? null : " ")
                : (r.nextInt(80) == 0 ? "12345678901234567890" : String.valueOf(1_000_000 + r.nextInt(8_999_999)));
        int longueur = r.nextInt(15) == 0 ? 57 + r.nextInt(4) : 5 + r.nextInt(45);
        StringBuilder nom = new StringBuilder();
        for (int k = 0; k < longueur; k++) {
            nom.append(k % 7 == 6 ? ' ' : (char) ('A' + r.nextInt(26)));
        }
        Integer paf = r.nextInt(50) == 0 ? null : Integer.valueOf(r.nextInt(50) == 0 ? -1 : r.nextInt(100_000));
        Integer prix = r.nextInt(50) == 0 ? (r.nextBoolean() ? null : Integer.valueOf(0))
                : Integer.valueOf(1 + r.nextInt(150_000));
        boolean active = r.nextInt(30) != 0;
        boolean estDetail = r.nextInt(25) == 0;
        int lien = r.nextInt(20);
        return new Boite("B" + r.nextInt(1_000_000), cip, nom.toString().trim(), active, estDetail, lien < 2, lien == 0,
                paf, prix);
    }

    private static Demande tirerDemande(Random r, Boite b) {
        int k = r.nextInt(20);
        Integer c = k == 0 ? null
                : Integer.valueOf(k == 1 ? 1 : k == 2 ? 0 : k == 3 ? -3 : k == 4 ? 5_001 : 2 + r.nextInt(100));
        Integer prixVente = null;
        int kp = r.nextInt(10);
        if (kp == 0) {
            prixVente = r.nextBoolean() ? 0 : CalculPrixDetail.PRIX_MAX + 1;
        } else if (kp < 4) {
            prixVente = 1 + r.nextInt(20_000);
        }
        int ks = r.nextInt(25);
        Integer seuil = ks == 0 ? Integer.valueOf(-1)
                : ks == 1 ? Integer.valueOf(SeuilDetail.MAX + 1) : ks < 8 ? null : Integer.valueOf(r.nextInt(500));
        Integer pafVu = b == null ? null
                : (r.nextInt(30) == 0 ? Integer.valueOf(b.paf == null ? 5 : b.paf + 1) : b.paf);
        Integer prixVu = b == null ? null
                : (r.nextInt(30) == 0 ? Integer.valueOf(b.prix == null ? 5 : b.prix + 5) : b.prix);
        if (r.nextInt(10) == 0) {
            pafVu = null;
            prixVu = null;
        }
        return new Demande(b == null ? "X" : b.id, c, prixVente, seuil, pafVu, prixVu);
    }

    @Test
    void exempleRetenu() {
        Boite b = new Boite("B1", "0000542", "VIT K1 CHEPLAPH 10MG/1ML S INJ/BU 5A", true, false, false, false, 4296,
                8795);
        Resultat r = ControleLigneDetail.controler(new Demande("B1", 5, null, null, 4296, 8795), b, false, false);
        assertEquals(Etat.PRET, r.etat);
        assertEquals(859, r.pafDetail.intValue()); // 4296 / 5 = 859,2 -> 859
        assertEquals(1760, r.prixPropose.intValue()); // 8795 / 5 = 1759 -> 1760
        assertEquals(1760, r.prixFinal.intValue());
        assertEquals(0, r.seuil);
        assertEquals("0000542D", b.cipDetail());
        assertEquals("VIT K1 CHEPLAPH 10MG/1ML S INJ/BU 5A DET", b.nomDetail());
        Resultat manuel = ControleLigneDetail.controler(new Demande("B1", 5, 1758, 20, null, null), b, false, false);
        assertEquals(Etat.PRET, manuel.etat);
        assertTrue(manuel.alerteMultipleDeCinq, "1758 : alerte sans blocage");
        Resultat un = ControleLigneDetail.controler(new Demande("B1", 1, null, null, null, null), b, false, false);
        assertEquals(Etat.CONTENANCE_INVALIDE, un.etat);
        assertNotNull(un.message);
    }
}
