package rest.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.AbstractEntity;
import dal.GammeProduit;
import dal.Laboratoire;
import dal.enumeration.Statut;
import java.lang.reflect.Proxy;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import javax.persistence.TypedQuery;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Ecrans « Laboratoire produits » et « Gamme produits » : enregistrement (POST v1/laboratoireproduits et
 * v1/gammeproduits).
 * <p>
 * Defaut du 09/12 : un laboratoire envoye sans identifiant ({"libelle":"..."}) recevait l'identifiant tire au hasard
 * par l'entite ; le depot le prenait pour une modification, ne trouvait aucune ligne, n'enregistrait rien et repondait
 * « succes ». Meme chose pour une gamme.
 * </p>
 * <p>
 * Test de COHERENCE sur 3 000 operations tirees au hasard (graine fixe), sur une table en memoire qui applique les
 * regles de la base : cle primaire, libelle unique (et code unique pour une gamme) selon la collation
 * utf8mb3_general_ci (casse, accents et espaces de fin ignores). Operations : creation sans identifiant (JSON sans « id
 * »), avec « id » nul, vide ou blanc, avec un identifiant inconnu ; modification d'une ligne existante (renommage, meme
 * nom, changement de casse) ; doublon d'un autre nom (casse, accents, espaces) ; libelle ou code vide. Regles : la
 * reponse dit vrai (succes = une ligne creee ou modifiee, refus = table inchangee) ; une creation ajoute exactement une
 * ligne, active, datee, au libelle sans espaces autour, sous un identifiant neuf ; une modification garde
 * l'identifiant, la date de creation et le nombre de lignes ; jamais une ligne que l'index unique refuserait (la base
 * ferait echouer la transaction : erreur 500 a l'ecran) ; un refus donne un message.
 * </p>
 */
class LaboratoireGammeEnregistrementCoherenceTest {

    private static final String[] NOMS = { "Sanofi", "PFIZER", "L'Oréal", "Bioderma", "Laboratoire 3", "Éléa",
            "Gamme soleil", "Ça va", "Dr. Smith", "Novartis", "Zentiva", "Biogaran" };

    /** variante d'un nom que la base tient pour egale : casse, accents, espaces de fin */
    private static String variante(Random r, String nom) {
        String v = nom;
        switch (r.nextInt(4)) {
        case 0:
            v = v.toUpperCase(Locale.ROOT);
            break;
        case 1:
            v = v.toLowerCase(Locale.ROOT);
            break;
        case 2:
            v = Normalizer.normalize(v, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
            break;
        default:
            break;
        }
        return (r.nextBoolean() ? "  " : "") + v + (r.nextBoolean() ? " " : "");
    }

    private enum Op {
        CREATION_SANS_ID, CREATION_ID_VIDE, CREATION_ID_INCONNU, MODIFICATION, MODIFICATION_MEME_NOM, DOUBLON, NOM_VIDE,
        CODE_VIDE
    }

    interface Depot<T> {
        ResultatEnregistrement enregistrer(T e);
    }

    private static Depot<Laboratoire> depotLabo(TableEssai.Table<Laboratoire> table) {
        EntityManager em = TableEssai.em(table);
        LaboratoireRepo d = new LaboratoireRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        return d::enregistrer;
    }

    private static Depot<GammeProduit> depotGamme(TableEssai.Table<GammeProduit> table) {
        EntityManager em = TableEssai.em(table);
        GammeProduitRepo d = new GammeProduitRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        return d::enregistrer;
    }

    /**
     * objet tel que Jackson le construit a partir du JSON de l'ecran ou d'un appel : constructeur puis champs envoyes
     */
    private static AbstractEntity recu(boolean gamme, Op op, Random r, String id, String libelle, String code) {
        AbstractEntity e = gamme ? new GammeProduit() : new Laboratoire();
        switch (op) {
        case CREATION_SANS_ID:
            break; // « id » absent du JSON : l'identifiant tire par l'entite reste
        case CREATION_ID_VIDE:
            e.setId(new String[] { null, "", "  " }[r.nextInt(3)]);
            break;
        case CREATION_ID_INCONNU:
            e.setId(UUID.randomUUID().toString());
            break;
        default:
            e.setId(id);
        }
        if (gamme) {
            ((GammeProduit) e).setLibelle(libelle);
            ((GammeProduit) e).setCode(code);
        } else {
            ((Laboratoire) e).setLibelle(libelle);
        }
        return e;
    }

    @Test
    @DisplayName("3 000 operations : la reponse dit vrai, une ligne par creation, jamais de doublon")
    void troisMilleOperations() {
        for (boolean gamme : new boolean[] { false, true }) {
            Random r = new Random(gamme ? 20261210L : 20261209L);
            TableEssai.Table<AbstractEntity> table = new TableEssai.Table<>(gamme);
            @SuppressWarnings({ "unchecked", "rawtypes" })
            Depot<AbstractEntity> depot = gamme ? (Depot) depotGamme((TableEssai.Table) table)
                    : (Depot) depotLabo((TableEssai.Table) table);
            Map<Op, Integer> vus = new HashMap<>();
            int suite = 0;
            for (int i = 0; i < 1500; i++) {
                Op op = Op.values()[r.nextInt(Op.values().length)];
                if (!gamme && op == Op.CODE_VIDE) {
                    op = Op.NOM_VIDE;
                }
                if (table.lignes.isEmpty()
                        && (op == Op.MODIFICATION || op == Op.MODIFICATION_MEME_NOM || op == Op.DOUBLON)) {
                    op = Op.CREATION_SANS_ID;
                }
                vus.merge(op, 1, Integer::sum);
                List<AbstractEntity> lignes = new ArrayList<>(table.lignes.values());
                AbstractEntity cible = lignes.isEmpty() ? null : lignes.get(r.nextInt(lignes.size()));
                String neuf = NOMS[r.nextInt(NOMS.length)] + " " + (++suite);
                String codeNeuf = "C" + suite;
                String id = cible == null ? null : cible.getId();
                String libelle;
                String code;
                switch (op) {
                case MODIFICATION_MEME_NOM:
                    libelle = variante(r, TableEssai.Table.libelle(cible));
                    code = gamme ? TableEssai.Table.code(cible) : null;
                    break;
                case DOUBLON: {
                    /* nom (ou code) d'une AUTRE ligne, sous une forme que la base tient pour egale */
                    AbstractEntity autre = lignes.get(r.nextInt(lignes.size()));
                    boolean surCode = gamme && r.nextBoolean();
                    libelle = surCode ? neuf : variante(r, TableEssai.Table.libelle(autre));
                    code = gamme ? (surCode ? variante(r, TableEssai.Table.code(autre)) : codeNeuf) : null;
                    if (r.nextBoolean() || lignes.size() < 2) {
                        id = null; // creation d'un doublon
                    } else {
                        AbstractEntity x = cible;
                        while (x == autre) {
                            x = lignes.get(r.nextInt(lignes.size()));
                        }
                        id = x.getId(); // modification d'une ligne vers le nom d'une autre
                    }
                    break;
                }
                case NOM_VIDE:
                    libelle = new String[] { null, "", "   " }[r.nextInt(3)];
                    code = gamme ? codeNeuf : null;
                    break;
                case CODE_VIDE:
                    libelle = neuf;
                    code = new String[] { null, "", "  " }[r.nextInt(3)];
                    break;
                default:
                    libelle = (r.nextBoolean() ? " " : "") + neuf + (r.nextBoolean() ? "  " : "");
                    code = gamme ? (r.nextBoolean() ? " " : "") + codeNeuf : null;
                }
                Op recuOp = op == Op.DOUBLON && id == null ? Op.CREATION_SANS_ID : op;
                if (op == Op.NOM_VIDE || op == Op.CODE_VIDE) {
                    recuOp = r.nextBoolean() || cible == null ? Op.CREATION_SANS_ID : Op.MODIFICATION;
                    id = recuOp == Op.MODIFICATION ? cible.getId() : null;
                }
                AbstractEntity e = recu(gamme, recuOp, r, id, libelle, code);
                String cas = (gamme ? "gamme" : "labo") + " op " + i + " " + op + " id=" + e.getId() + " [" + libelle
                        + "] [" + code + "]";

                Map<String, String> avant = new LinkedHashMap<>();
                Map<String, LocalDateTime> creesAvant = new HashMap<>();
                for (AbstractEntity x : table.lignes.values()) {
                    avant.put(x.getId(), TableEssai.Table.libelle(x) + "|" + TableEssai.Table.code(x));
                    creesAvant.put(x.getId(), x.getCreatedAt());
                }
                ResultatEnregistrement res = depot.enregistrer(e);
                assertNotNull(res, cas);
                table.valider(); // fin de transaction : la base ne refuse rien
                Map<String, String> apres = new LinkedHashMap<>();
                for (AbstractEntity x : table.lignes.values()) {
                    apres.put(x.getId(), TableEssai.Table.libelle(x) + "|" + TableEssai.Table.code(x));
                }

                boolean refusAttendu = op == Op.DOUBLON || op == Op.NOM_VIDE || op == Op.CODE_VIDE;
                assertEquals(!refusAttendu, res.isSucces(), cas + " : " + res.getMessage());
                if (!res.isSucces()) {
                    assertEquals(avant, apres, cas + " : refus sans rien changer");
                    assertTrue(res.getMessage() != null && !res.getMessage().trim().isEmpty(),
                            cas + " : refus explique");
                    continue;
                }
                boolean creation = op == Op.CREATION_SANS_ID || op == Op.CREATION_ID_VIDE
                        || op == Op.CREATION_ID_INCONNU;
                assertEquals(avant.size() + (creation ? 1 : 0), apres.size(), cas + " : nombre de lignes");
                AbstractEntity ligne = res.getEntite() == null ? null
                        : table.lignes.get(((AbstractEntity) res.getEntite()).getId());
                assertNotNull(ligne, cas + " : la ligne rendue est en base");
                assertEquals(libelle.trim(), TableEssai.Table.libelle(ligne), cas + " : libelle sans espaces autour");
                if (gamme) {
                    assertEquals(code.trim(), TableEssai.Table.code(ligne), cas + " : code sans espaces autour");
                }
                assertEquals(Statut.ENABLE, ligne.getStatus(), cas);
                assertNotNull(ligne.getModifiedAt(), cas);
                if (creation) {
                    assertFalse(avant.containsKey(ligne.getId()), cas + " : identifiant neuf");
                    assertNotNull(ligne.getCreatedAt(), cas);
                } else {
                    assertEquals(id, ligne.getId(), cas + " : meme identifiant");
                    assertEquals(creesAvant.get(id), ligne.getCreatedAt(), cas + " : date de creation gardee");
                    Map<String, String> autres = new LinkedHashMap<>(apres);
                    autres.remove(id);
                    Map<String, String> autresAvant = new LinkedHashMap<>(avant);
                    autresAvant.remove(id);
                    assertEquals(autresAvant, autres, cas + " : les autres lignes ne bougent pas");
                }
            }
            for (Op op : Op.values()) {
                if (gamme || op != Op.CODE_VIDE) {
                    assertTrue(vus.getOrDefault(op, 0) > 60,
                            (gamme ? "gamme" : "labo") + " : cas " + op + " trop rares : " + vus);
                }
            }
            assertTrue(table.lignes.size() > 300, "table remplie : " + table.lignes.size());
        }
    }
}
