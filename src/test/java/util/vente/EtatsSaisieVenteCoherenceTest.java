package util.vente;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import util.vente.EtatsSaisieVente.Contexte;
import util.vente.EtatsSaisieVente.Decision;
import util.vente.EtatsSaisieVente.Droit;
import util.vente.EtatsSaisieVente.Etat;
import util.vente.EtatsSaisieVente.Geste;

/**
 * Cahier des charges du 24/11, point 2 : machine d'états d'une vente en saisie (vente et vente en dépôt).
 * <p>
 * Constat : la vente était enregistrée dès le premier produit avec le même statut qu'une vente mise en attente ; la
 * liste « Ventes en attente » montrait les ventes en cours de saisie sur les autres postes, et « Retour » laissait la
 * vente dans la liste. Règles : « en cours de saisie », « en attente », « interrompue », « abandonnée » et « clôturée »
 * sont distincts ; une vente en cours n'est jamais rappelable ; chaque geste a son droit ; toute transition passe par
 * une seule décision.
 * <p>
 * Toutes les combinaisons sont parcourues (5 états, tous les gestes, 32 combinaisons des 5 droits, auteur ou non, même
 * jour ou non, vente tenue ou non, geste du système ou d'un utilisateur), puis 1 000 ventes de suite tirées au hasard.
 */
class EtatsSaisieVenteCoherenceTest {

    private static Set<Droit> droits(int masque) {
        EnumSet<Droit> s = EnumSet.noneOf(Droit.class);
        for (Droit d : Droit.values()) {
            if ((masque & (1 << d.ordinal())) != 0) {
                s.add(d);
            }
        }
        return s;
    }

    private static String decrire(Etat e, Geste g, Contexte c) {
        return e + " + " + g + " droits=" + c.droits + " auteur=" + c.auteur + " memeJour=" + c.memeJour + " tenue="
                + c.tenueParCePoste + " systeme=" + c.systeme;
    }

    @Test
    void toutesLesCombinaisons() {
        assertEquals(5, Droit.values().length);
        Map<Etat, Integer> atteints = new EnumMap<>(Etat.class);
        int cas = 0;
        for (Etat e : Etat.values()) {
            for (Geste g : Geste.values()) {
                for (int m = 0; m < 32; m++) {
                    for (int bits = 0; bits < 16; bits++) {
                        Contexte c = new Contexte(droits(m), (bits & 1) != 0, (bits & 2) != 0, (bits & 4) != 0,
                                (bits & 8) != 0);
                        Decision d = EtatsSaisieVente.decider(e, g, c);
                        String k = decrire(e, g, c) + " -> " + d.etat + " " + d.motif;
                        cas++;
                        assertNotNull(d.etat, k);
                        if (!d.admis) {
                            // un refus ne change rien et dit pourquoi
                            assertEquals(e, d.etat, k);
                            assertTrue(d.motif != null && d.motif.length() > 10, k);
                            continue;
                        }
                        atteints.merge(d.etat, 1, Integer::sum);
                        assertEquals(EtatsSaisieVente.CIBLE.get(g), d.etat, k);
                        // états finals : on n'en sort jamais
                        assertFalse(e == Etat.ABANDONNEE || e == Etat.CLOTUREE, k);
                        // gestes du système et gestes des utilisateurs ne se mélangent pas
                        assertEquals(g.systeme, c.systeme, k);
                        switch (g) {
                        case METTRE_EN_ATTENTE:
                            assertEquals(Etat.EN_COURS, e, k);
                            assertTrue(c.droits.contains(Droit.METTRE_EN_ATTENTE) && c.tenueParCePoste, k);
                            break;
                        case REPRENDRE_ATTENTE:
                            assertEquals(Etat.EN_ATTENTE, e, k);
                            assertTrue(c.droits.contains(Droit.REPRENDRE_ATTENTE) && c.memeJour, k);
                            break;
                        case RETOUR_SUPPRIMER:
                        case CLOTURER:
                            assertEquals(Etat.EN_COURS, e, k);
                            assertTrue(c.tenueParCePoste, k);
                            break;
                        case INTERROMPRE:
                            assertEquals(Etat.EN_COURS, e, k);
                            break;
                        case SIGNAL_RETROUVE:
                            // retour du 01/12 : aussi la vente retournée en attente par une coupure, même session
                            assertTrue(e == Etat.INTERROMPUE || e == Etat.EN_ATTENTE, k);
                            assertTrue(c.tenueParCePoste && c.memeJour, k);
                            break;
                        case REPRENDRE_INTERROMPUE:
                            assertEquals(Etat.INTERROMPUE, e, k);
                            assertTrue(c.memeJour, k);
                            assertTrue(c.auteur || c.droits.contains(Droit.REPRENDRE_INTERROMPUE_AUTRUI), k);
                            break;
                        case ABANDONNER_INTERROMPUE:
                            // fin du décompte du bandeau : l'auteur seul, le jour même, une saisie interrompue
                            assertEquals(Etat.INTERROMPUE, e, k);
                            assertTrue(c.auteur && c.memeJour, k);
                            break;
                        case RETOUR_EN_ATTENTE:
                            assertEquals(Etat.EN_COURS, e, k);
                            assertTrue(c.systeme, k);
                            break;
                        case REPRENDRE_ICI:
                            // plan du 08/12, point 9 : une vente en cours ailleurs, le jour même, avec le droit
                            assertEquals(Etat.EN_COURS, e, k);
                            assertTrue(c.droits.contains(Droit.REPRENDRE_ICI) && c.memeJour && !c.tenueParCePoste, k);
                            break;
                        case EXPIRER:
                            assertFalse(c.memeJour, k);
                            assertTrue(e == Etat.EN_COURS || e == Etat.EN_ATTENTE || e == Etat.INTERROMPUE, k);
                            break;
                        default:
                            throw new AssertionError(k);
                        }
                    }
                }
            }
        }
        assertEquals(5 * Geste.values().length * 32 * 16, cas);
        // chaque état d'arrivée est atteint par au moins un geste admis
        for (Etat e : EnumSet.of(Etat.EN_COURS, Etat.EN_ATTENTE, Etat.INTERROMPUE, Etat.ABANDONNEE, Etat.CLOTUREE)) {
            assertTrue(atteints.getOrDefault(e, 0) > 0, "jamais atteint : " + e);
        }
    }

    @Test
    void uneVenteEnCoursNEstJamaisRappelable() {
        for (int m = 0; m < 32; m++) {
            for (int bits = 0; bits < 16; bits++) {
                Contexte c = new Contexte(droits(m), (bits & 1) != 0, (bits & 2) != 0, (bits & 4) != 0,
                        (bits & 8) != 0);
                for (Geste g : EnumSet.of(Geste.REPRENDRE_ATTENTE, Geste.REPRENDRE_INTERROMPUE,
                        Geste.SIGNAL_RETROUVE)) {
                    assertFalse(EtatsSaisieVente.decider(Etat.EN_COURS, g, c).admis, decrire(Etat.EN_COURS, g, c));
                }
            }
        }
        assertFalse(EtatsSaisieVente.rappelable(Etat.EN_COURS));
        assertTrue(EtatsSaisieVente.rappelable(Etat.EN_ATTENTE));
        assertFalse(EtatsSaisieVente.rappelable(Etat.INTERROMPUE));
        assertFalse(EtatsSaisieVente.rappelable(Etat.ABANDONNEE));
        assertFalse(EtatsSaisieVente.rappelable(Etat.CLOTUREE));
    }

    @Test
    void chaqueDroitEstNecessaire() {
        Contexte tout = new Contexte(EnumSet.allOf(Droit.class), false, true, true, false);
        assertTrue(EtatsSaisieVente.decider(Etat.EN_COURS, Geste.METTRE_EN_ATTENTE, tout).admis);
        assertTrue(EtatsSaisieVente.decider(Etat.EN_ATTENTE, Geste.REPRENDRE_ATTENTE, tout).admis);
        assertTrue(EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.REPRENDRE_INTERROMPUE, tout).admis);
        Object[][] cas = { { Droit.METTRE_EN_ATTENTE, Etat.EN_COURS, Geste.METTRE_EN_ATTENTE },
                { Droit.REPRENDRE_ATTENTE, Etat.EN_ATTENTE, Geste.REPRENDRE_ATTENTE },
                { Droit.REPRENDRE_INTERROMPUE_AUTRUI, Etat.INTERROMPUE, Geste.REPRENDRE_INTERROMPUE } };
        for (Object[] x : cas) {
            EnumSet<Droit> sans = EnumSet.allOf(Droit.class);
            sans.remove(x[0]);
            Decision d = EtatsSaisieVente.decider((Etat) x[1], (Geste) x[2],
                    new Contexte(sans, false, true, true, false));
            assertFalse(d.admis, String.valueOf(x[0]));
            assertTrue(d.motif.contains("Droit manquant"), d.motif);
        }
        // l'auteur reprend sa propre saisie interrompue sans droit particulier
        assertTrue(EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.REPRENDRE_INTERROMPUE,
                new Contexte(EnumSet.noneOf(Droit.class), true, true, false, false)).admis);
    }

    /**
     * Retour du 25/11 : décompte de 30 s sur le bandeau « Saisie interrompue » ; non reprise, la vente est abandonnée.
     * Seul l'auteur, le jour même ; jamais une autre caissière, même avec le droit de reprendre la saisie d'un autre
     * (l'écran d'administration ne supprime rien tout seul) ; jamais une vente en cours, en attente ou close.
     */
    /**
     * Plan du 08/12, point 9 : « Reprendre ici ». Seule une vente en cours de saisie AILLEURS se reprend ici, le jour
     * même, avec le droit ; sans lui, ou déjà ouverte ici, ou dans un autre état : refus motivé, rien ne change. Une
     * vente en cours reste non rappelable par la liste : la reprise forcée est un geste à part, tracé.
     */
    @Test
    void reprendreIciEstReserveAuDroitEtAUneVenteEnCoursAilleurs() {
        Contexte ailleurs = new Contexte(EnumSet.of(Droit.REPRENDRE_ICI), false, true, false, false);
        Decision d = EtatsSaisieVente.decider(Etat.EN_COURS, Geste.REPRENDRE_ICI, ailleurs);
        assertTrue(d.admis);
        assertEquals(Etat.EN_COURS, d.etat);
        Decision sans = EtatsSaisieVente.decider(Etat.EN_COURS, Geste.REPRENDRE_ICI,
                new Contexte(EnumSet.complementOf(EnumSet.of(Droit.REPRENDRE_ICI)), true, true, false, false));
        assertFalse(sans.admis);
        assertTrue(sans.motif.contains(Droit.REPRENDRE_ICI.libelle), sans.motif);
        assertFalse(EtatsSaisieVente.decider(Etat.EN_COURS, Geste.REPRENDRE_ICI,
                new Contexte(EnumSet.allOf(Droit.class), true, true, true, false)).admis);
        assertFalse(EtatsSaisieVente.decider(Etat.EN_COURS, Geste.REPRENDRE_ICI,
                new Contexte(EnumSet.allOf(Droit.class), true, false, false, false)).admis);
        assertFalse(EtatsSaisieVente.decider(Etat.EN_COURS, Geste.REPRENDRE_ICI,
                new Contexte(EnumSet.allOf(Droit.class), true, true, false, true)).admis);
        for (Etat e : EnumSet.complementOf(EnumSet.of(Etat.EN_COURS))) {
            Decision x = EtatsSaisieVente.decider(e, Geste.REPRENDRE_ICI, ailleurs);
            assertFalse(x.admis, e.name());
            assertEquals(e, x.etat, e.name());
        }
        assertFalse(Geste.REPRENDRE_ICI.systeme);
        assertFalse(EtatsSaisieVente.rappelable(Etat.EN_COURS));
    }

    @Test
    void finDuDecompteAbandonneLaSaisieInterrompueDeLAuteur() {
        Contexte auteur = new Contexte(EnumSet.noneOf(Droit.class), true, true, false, false);
        Decision d = EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.ABANDONNER_INTERROMPUE, auteur);
        assertTrue(d.admis, d.motif);
        assertEquals(Etat.ABANDONNEE, d.etat);
        Contexte autre = new Contexte(EnumSet.allOf(Droit.class), false, true, true, false);
        assertFalse(EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.ABANDONNER_INTERROMPUE, autre).admis);
        Contexte hier = new Contexte(EnumSet.allOf(Droit.class), true, false, true, false);
        assertFalse(EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.ABANDONNER_INTERROMPUE, hier).admis);
        for (Etat e : EnumSet.of(Etat.EN_COURS, Etat.EN_ATTENTE, Etat.ABANDONNEE, Etat.CLOTUREE)) {
            assertFalse(EtatsSaisieVente.decider(e, Geste.ABANDONNER_INTERROMPUE, auteur).admis, e.name());
        }
        assertFalse(Geste.ABANDONNER_INTERROMPUE.systeme);
    }

    @Test
    void leLendemainUneSaisieInterrompueEstAbandonnee() {
        Contexte hier = new Contexte(EnumSet.allOf(Droit.class), true, false, true, false);
        Decision d = EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.REPRENDRE_INTERROMPUE, hier);
        assertFalse(d.admis);
        assertTrue(d.motif.contains("jour même"), d.motif);
        Decision e = EtatsSaisieVente.decider(Etat.INTERROMPUE, Geste.EXPIRER,
                new Contexte(EnumSet.noneOf(Droit.class), false, false, false, true));
        assertTrue(e.admis);
        assertEquals(Etat.ABANDONNEE, e.etat);
    }

    /**
     * Retour du 01/12 : une prévente scannée (ou une vente en attente rappelée) dont la saisie est coupée (poste fermé,
     * réseau coupé, autre menu) retourne en attente au lieu d'être « interrompue » : elle reste rappelable par son
     * numéro, depuis un autre poste, et n'est jamais abandonnée par le décompte du bandeau.
     */
    @Test
    void uneVenteRepriseDeLaFileCoupeeRetourneEnAttente() {
        Random r = new Random(20261201L);
        int admis = 0;
        for (int i = 0; i < 5000; i++) {
            Contexte systeme = new Contexte(droits(r.nextInt(32)), r.nextBoolean(), r.nextBoolean(), r.nextBoolean(),
                    true);
            Decision d = EtatsSaisieVente.decider(Etat.EN_COURS, Geste.RETOUR_EN_ATTENTE, systeme);
            assertTrue(d.admis, d.motif);
            assertEquals(Etat.EN_ATTENTE, d.etat);
            assertTrue(EtatsSaisieVente.rappelable(d.etat));
            // le bandeau ne l'abandonne jamais : elle n'est pas « interrompue »
            Contexte auteur = new Contexte(droits(r.nextInt(32)), true, true, r.nextBoolean(), false);
            assertFalse(EtatsSaisieVente.decider(d.etat, Geste.ABANDONNER_INTERROMPUE, auteur).admis);
            // un autre poste la rappelle, droit et jour même
            Contexte autrePoste = new Contexte(EnumSet.of(Droit.REPRENDRE_ATTENTE), r.nextBoolean(), true, false,
                    false);
            assertEquals(Etat.EN_COURS, EtatsSaisieVente.decider(d.etat, Geste.REPRENDRE_ATTENTE, autrePoste).etat);
            // le poste qui la tenait la retrouve à son retour de signal ; un autre poste, non
            assertTrue(EtatsSaisieVente.decider(d.etat, Geste.SIGNAL_RETROUVE,
                    new Contexte(EnumSet.noneOf(Droit.class), r.nextBoolean(), true, true, false)).admis);
            assertFalse(EtatsSaisieVente.decider(d.etat, Geste.SIGNAL_RETROUVE,
                    new Contexte(EnumSet.allOf(Droit.class), r.nextBoolean(), true, false, false)).admis);
            // jamais demandé par un utilisateur, jamais depuis un autre état
            assertFalse(EtatsSaisieVente.decider(Etat.EN_COURS, Geste.RETOUR_EN_ATTENTE,
                    new Contexte(EnumSet.allOf(Droit.class), true, true, true, false)).admis);
            for (Etat e : EnumSet.of(Etat.EN_ATTENTE, Etat.INTERROMPUE, Etat.ABANDONNEE, Etat.CLOTUREE)) {
                assertFalse(EtatsSaisieVente.decider(e, Geste.RETOUR_EN_ATTENTE, systeme).admis, e.name());
            }
            admis++;
        }
        assertEquals(5000, admis);
        assertTrue(Geste.RETOUR_EN_ATTENTE.systeme);
    }

    /**
     * Retour du 01/12 : un numéro scanné hors de la file dit pourquoi (en cours sur un poste, interrompue, abandonnée,
     * validée), avec le numéro et le poste ; une vente en attente ou sans état garde le message d'avant.
     */
    @Test
    void messageDuScanHorsDeLaFile() {
        Random r = new Random(20261202L);
        for (int i = 0; i < 2000; i++) {
            String numero = r.nextInt(5) == 0 ? (r.nextBoolean() ? null : "  ") : "2612" + (10000 + r.nextInt(90000));
            String poste = r.nextInt(4) == 0 ? null : "POSTE-" + r.nextInt(30);
            for (Etat e : Etat.values()) {
                String m = EtatsSaisieVente.messageScan(e, numero, poste);
                if (e == Etat.EN_ATTENTE) {
                    assertEquals(null, m);
                    continue;
                }
                assertNotNull(m, e.name());
                assertTrue(m.startsWith("Vente " + (numero == null || numero.trim().isEmpty() ? "?" : numero)), m);
                assertFalse(m.contains("null"), m);
                if (e == Etat.EN_COURS) {
                    assertTrue(m.contains("en cours de saisie sur un poste"), m);
                }
                if (e == Etat.EN_COURS || e == Etat.INTERROMPUE) {
                    assertEquals(poste != null, m.contains("(" + poste + ")"), m);
                }
            }
        }
        assertEquals(null, EtatsSaisieVente.messageScan(null, "1", "P"));
    }

    @Test
    void lesNomsEnBaseSontStables() {
        // valeurs écrites dans t_preenregistrement.etat_saisie et dans le journal de preuve
        assertEquals("EN_COURS,EN_ATTENTE,INTERROMPUE,ABANDONNEE,CLOTUREE",
                String.join(",", java.util.Arrays.stream(Etat.values()).map(Enum::name).toArray(String[]::new)));
        for (Etat e : Etat.values()) {
            assertEquals(e, EtatsSaisieVente.lire(e.name()));
            assertTrue(e.libelle.length() > 5);
        }
        assertEquals(null, EtatsSaisieVente.lire(null));
        assertEquals(null, EtatsSaisieVente.lire("is_Process"));
    }

    /** 1 000 ventes de suite, gestes tirés au hasard : toujours un seul état, jamais de sortie d'un état final. */
    @Test
    void milleVentesDeSuite() {
        Random r = new Random(20261124L);
        Geste[] gestes = Geste.values();
        int cloturees = 0, abandonnees = 0, attentes = 0;
        for (int v = 0; v < 1000; v++) {
            Etat e = Etat.EN_COURS;
            boolean vueEnAttente = false;
            for (int pas = 0; pas < 40 && e != Etat.CLOTUREE && e != Etat.ABANDONNEE; pas++) {
                Geste g = gestes[r.nextInt(gestes.length)];
                Contexte c = new Contexte(droits(r.nextInt(32)), r.nextBoolean(), r.nextInt(10) != 0, r.nextBoolean(),
                        g.systeme);
                Decision d = EtatsSaisieVente.decider(e, g, c);
                if (d.admis) {
                    // une vente quitte « en attente » seulement par une reprise, le signal du poste qui la tenait
                    // (retour du 01/12) ou l'expiration
                    if (e == Etat.EN_ATTENTE) {
                        assertTrue(g == Geste.REPRENDRE_ATTENTE || g == Geste.SIGNAL_RETROUVE || g == Geste.EXPIRER,
                                g.name());
                    }
                    // jamais d'abandon le jour même sans geste d'un utilisateur
                    if (d.etat == Etat.ABANDONNEE && c.memeJour) {
                        assertFalse(g.systeme, g.name());
                    }
                    e = d.etat;
                    vueEnAttente |= e == Etat.EN_ATTENTE;
                }
            }
            cloturees += e == Etat.CLOTUREE ? 1 : 0;
            abandonnees += e == Etat.ABANDONNEE ? 1 : 0;
            attentes += vueEnAttente ? 1 : 0;
        }
        assertTrue(cloturees > 100 && abandonnees > 100 && attentes > 100,
                cloturees + "/" + abandonnees + "/" + attentes);
    }
}
