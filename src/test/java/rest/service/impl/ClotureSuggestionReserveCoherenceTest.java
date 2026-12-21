package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TSuggestionReserve;
import dal.TSuggestionReserveDetail;
import dal.TUser;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Random;
import javax.persistence.NamedQueries;
import javax.persistence.NamedQuery;
import org.junit.jupiter.api.Test;

/**
 * Plan du 20/12, points 1 et 4.b : regles de la cloture d'une suggestion de reserve traitee en partie, et de la
 * suggestion automatique qui recoit les produits, verifiees sur des milliers de cas tires au hasard (graine fixe).
 */
class ClotureSuggestionReserveCoherenceTest {

    private static final String[] ETATS = { TSuggestionReserveDetail.ETAT_PROPOSEE,
            TSuggestionReserveDetail.ETAT_MODIFIEE, TSuggestionReserveDetail.ETAT_SUPPRIMEE,
            TSuggestionReserveDetail.ETAT_TRAITEE, TSuggestionReserveDetail.ETAT_ECHEC,
            TSuggestionReserveDetail.ETAT_ANNULEE };
    private static final String[] STATUTS = { TSuggestionReserve.STATUT_A_TRAITER, TSuggestionReserve.STATUT_EN_COURS,
            TSuggestionReserve.STATUT_TRAITEE, TSuggestionReserve.STATUT_SUPPRIMEE, TSuggestionReserve.STATUT_ANNULEE };

    /** Simule la cloture : chaque ligne non resolue devient SUPPRIMEE, les autres restent telles quelles. */
    private static List<String> apresCloture(List<String> etats) {
        List<String> r = new ArrayList<>();
        for (String e : etats) {
            r.add(ClotureSuggestionReserve.resolue(e) ? e : TSuggestionReserveDetail.ETAT_SUPPRIMEE);
        }
        return r;
    }

    @Test
    void clotureSurDesMilliersDeSuggestionsTireesAuHasard() {
        Random alea = new Random(20261220L);
        int cloturables = 0, nonCloturables = 0;
        for (int cas = 0; cas < 20000; cas++) {
            int n = alea.nextInt(12); // de 0 a 11 lignes, zero compris
            List<String> etats = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                etats.add(ETATS[alea.nextInt(ETATS.length)]);
            }
            String statut = STATUTS[alea.nextInt(STATUTS.length)];
            int traitees = Collections.frequency(etats, TSuggestionReserveDetail.ETAT_TRAITEE);
            int aFaire = 0;
            for (String e : etats) {
                if (TSuggestionReserveDetail.ETAT_PROPOSEE.equals(e) || TSuggestionReserveDetail.ETAT_MODIFIEE.equals(e)
                        || TSuggestionReserveDetail.ETAT_ECHEC.equals(e)) {
                    aFaire++;
                }
            }
            // regles : cloturable = en cours ET au moins une ligne traitee ; retirees = proposees + modifiees + echecs
            boolean attendu = TSuggestionReserve.STATUT_EN_COURS.equals(statut) && traitees > 0;
            assertEquals(attendu, ClotureSuggestionReserve.cloturable(statut, etats), statut + " " + etats);
            assertEquals(traitees, ClotureSuggestionReserve.traitees(etats));
            assertEquals(aFaire, ClotureSuggestionReserve.aRetirer(etats), etats.toString());
            if (!attendu) {
                nonCloturables++;
                continue;
            }
            cloturables++;
            List<String> apres = apresCloture(etats);
            // les mouvements faits restent : autant de lignes traitees et annulees qu'avant, au meme rang
            for (int i = 0; i < n; i++) {
                if (ClotureSuggestionReserve.resolue(etats.get(i))) {
                    assertEquals(etats.get(i), apres.get(i));
                } else {
                    assertEquals(TSuggestionReserveDetail.ETAT_SUPPRIMEE, apres.get(i));
                }
            }
            assertEquals(traitees, ClotureSuggestionReserve.traitees(apres));
            assertEquals(Collections.frequency(etats, TSuggestionReserveDetail.ETAT_ANNULEE),
                    Collections.frequency(apres, TSuggestionReserveDetail.ETAT_ANNULEE));
            // somme : retirees + deja retirees = lignes retirees apres ; total des lignes inchange
            assertEquals(aFaire + Collections.frequency(etats, TSuggestionReserveDetail.ETAT_SUPPRIMEE),
                    Collections.frequency(apres, TSuggestionReserveDetail.ETAT_SUPPRIMEE));
            assertEquals(n, apres.size());
            // plus rien a faire ensuite : une seconde cloture ne retire rien, et la suggestion est terminee
            assertEquals(0, ClotureSuggestionReserve.aRetirer(apres));
            assertTrue(ClotureSuggestionReserve.termineeApresRetrait(TSuggestionReserve.STATUT_EN_COURS, apres));
            // le motif dit le bon nombre, au singulier ou au pluriel, et tient dans la colonne (255)
            String motif = ClotureSuggestionReserve.motif(aFaire);
            assertTrue(motif.startsWith("Clôturée avec " + aFaire + " ligne"), motif);
            assertEquals(aFaire > 1, motif.endsWith("lignes non traitées"), motif);
            assertTrue(motif.length() <= 255);
        }
        assertTrue(cloturables > 1000 && nonCloturables > 1000, cloturables + " / " + nonCloturables);
    }

    @Test
    void retraitDeLaDerniereLigneRestante() {
        Random alea = new Random(4242L);
        for (int cas = 0; cas < 5000; cas++) {
            int n = 1 + alea.nextInt(10);
            List<String> etats = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                etats.add(ETATS[alea.nextInt(ETATS.length)]);
            }
            String statut = STATUTS[alea.nextInt(STATUTS.length)];
            boolean attendu = TSuggestionReserve.STATUT_EN_COURS.equals(statut)
                    && etats.contains(TSuggestionReserveDetail.ETAT_TRAITEE)
                    && ClotureSuggestionReserve.aRetirer(etats) == 0;
            assertEquals(attendu, ClotureSuggestionReserve.termineeApresRetrait(statut, etats), statut + " " + etats);
        }
        // cas limites ecrits a la main
        String en = TSuggestionReserve.STATUT_EN_COURS;
        assertTrue(ClotureSuggestionReserve.termineeApresRetrait(en, Arrays.asList("TRAITEE", "SUPPRIMEE")));
        assertFalse(ClotureSuggestionReserve.termineeApresRetrait(en, Arrays.asList("SUPPRIMEE", "SUPPRIMEE")),
                "rien de traite : la suggestion reste supprimable, elle n'est pas terminee");
        assertFalse(ClotureSuggestionReserve.termineeApresRetrait(en, Arrays.asList("TRAITEE", "ECHEC")),
                "une ligne en echec reste a faire");
        assertFalse(ClotureSuggestionReserve.termineeApresRetrait(TSuggestionReserve.STATUT_A_TRAITER,
                Arrays.asList("TRAITEE", "SUPPRIMEE")));
        assertFalse(ClotureSuggestionReserve.cloturable(en, Collections.<String> emptyList()));
        assertEquals("Clôturée avec 1 ligne non traitée", ClotureSuggestionReserve.motif(1));
        assertEquals("Clôturée avec 0 ligne non traitée", ClotureSuggestionReserve.motif(0));
        assertEquals("Clôturée avec 73 lignes non traitées", ClotureSuggestionReserve.motif(73));
    }

    @Test
    void suggestionAutomatiqueLibreAuxAjoutsTantQuePersonneNeLaSaisit() {
        long maintenant = 1_800_000_000_000L;
        long expiration = 20L * 60L * 1000L;
        Random alea = new Random(7L);
        for (int cas = 0; cas < 10000; cas++) {
            String statut = STATUTS[alea.nextInt(STATUTS.length)];
            boolean pose = alea.nextBoolean();
            Date dt = alea.nextInt(5) == 0 ? null
                    : new Date(maintenant - (long) (alea.nextDouble() * 2 * expiration));
            boolean actif = pose && dt != null && maintenant - dt.getTime() <= expiration;
            boolean attendu = TSuggestionReserve.STATUT_A_TRAITER.equals(statut) && !actif;
            assertEquals(attendu, SuggestionReserveServiceImpl.saisieLibre(statut, pose, dt, maintenant),
                    statut + " " + pose + " " + dt);
        }
        // a la limite exacte du delai, le verrou est encore actif (meme regle que verifierVerrou : > et non >=)
        assertFalse(SuggestionReserveServiceImpl.saisieLibre("A_TRAITER", true, new Date(maintenant - expiration),
                maintenant));
        assertTrue(SuggestionReserveServiceImpl.saisieLibre("A_TRAITER", true, new Date(maintenant - expiration - 1),
                maintenant));
    }

    @Test
    void laRequeteDeLaSuggestionAutoNeRegardePlusLOuvertureMaisLeVerrou() {
        String jpql = null;
        for (NamedQuery q : TSuggestionReserve.class.getAnnotation(NamedQueries.class).value()) {
            if ("TSuggestionReserve.findOuverteAuto".equals(q.name())) {
                jpql = q.query();
            }
        }
        assertTrue(jpql != null && !jpql.contains("dtOUVERTURE"), jpql);
        assertTrue(jpql.contains("s.dtVERROU < :limiteVerrou") && jpql.contains("s.lgUSERVERROUID IS NULL"), jpql);
        assertTrue(jpql.contains("s.strSTATUT = 'A_TRAITER'"), jpql);
    }

    @Test
    void leCompteSystemeSeLitSysteme() {
        TUser systeme = new TUser("00");
        systeme.setStrFIRSTNAME("admin@02");
        systeme.setStrLASTNAME("admin@02");
        assertEquals("Système", SuggestionReserveServiceImpl.nomUtilisateur(systeme));
        TUser caissiere = new TUser("123");
        caissiere.setStrFIRSTNAME("Awa");
        caissiere.setStrLASTNAME("Kone");
        assertEquals("Awa Kone", SuggestionReserveServiceImpl.nomUtilisateur(caissiere));
        assertEquals("", SuggestionReserveServiceImpl.nomUtilisateur(null));
    }
}
