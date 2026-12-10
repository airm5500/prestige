/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.repo;

import dal.GammeProduit;
import dal.enumeration.Statut;
import java.time.LocalDateTime;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;

/**
 *
 * @author koben
 */
@Stateless
public class GammeProduitRepo extends AbstractRepoImpl<GammeProduit> {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public GammeProduitRepo() {
        super(GammeProduit.class);
    }

    @Override
    protected EntityManager getEntityManager() {
        return em;
    }

    /**
     * Creation ou modification depuis l'ecran « Gamme produits » (POST v1/gammeproduits).
     * <p>
     * Defaut du 09/12 : la gamme recoit un identifiant tire au hasard des sa construction ; envoyee sans « id », elle
     * etait prise pour une modification d'une ligne inexistante, rien n'etait ecrit et la reponse disait « succes ».
     * Desormais : identifiant connu en base = modification de cette ligne, sinon creation sous un identifiant neuf.
     * Code et libelle sans espaces autour, obligatoires, et refuses s'ils sont deja pris par une autre gamme (la base,
     * en utf8mb3_general_ci, ignore la casse, les accents et les espaces de fin).
     * </p>
     */
    public ResultatEnregistrement enregistrer(GammeProduit recue) {
        String libelle = recue.getLibelle() == null ? "" : recue.getLibelle().trim();
        String code = recue.getCode() == null ? "" : recue.getCode().trim();
        if (code.isEmpty()) {
            return ResultatEnregistrement.refus("Le code est obligatoire.");
        }
        if (libelle.isEmpty()) {
            return ResultatEnregistrement.refus("Le libellé est obligatoire.");
        }
        GammeProduit existante = StringUtils.isBlank(recue.getId()) ? null
                : getEntityManager().find(GammeProduit.class, recue.getId());
        String idExclu = existante == null ? "" : existante.getId();
        if (prise("code", code, idExclu)) {
            return ResultatEnregistrement.refus("Le code « " + code + " » existe déjà.");
        }
        if (prise("libelle", libelle, idExclu)) {
            return ResultatEnregistrement.refus("La gamme « " + libelle + " » existe déjà.");
        }
        if (existante == null) {
            GammeProduit neuve = new GammeProduit().code(code).libelle(libelle);
            neuve.setId(UUID.randomUUID().toString());
            this.save(neuve);
            return ResultatEnregistrement.succes(neuve);
        }
        existante.setCode(code);
        existante.setLibelle(libelle);
        existante.setModifiedAt(LocalDateTime.now());
        existante.setStatus(Statut.ENABLE);
        return ResultatEnregistrement.succes(existante);
    }

    /** valeur deja portee par une autre gamme (comparaison de la base : casse, accents, espaces de fin ignores) */
    private boolean prise(String champ, String valeur, String idExclu) {
        return !getEntityManager()
                .createQuery("SELECT o.id FROM GammeProduit o WHERE o." + champ + " = :" + champ + " AND o.id <> :id",
                        String.class)
                .setParameter(champ, valeur).setParameter("id", idExclu).setMaxResults(1).getResultList().isEmpty();
    }

    /** ancien point d'entree : la gamme enregistree, ou null si elle est refusee */
    public GammeProduit saveOrUpdate(GammeProduit gammeProduit) {
        ResultatEnregistrement r = enregistrer(gammeProduit);
        return r.isSucces() ? (GammeProduit) r.getEntite() : null;
    }

    /**
     * Suppression depuis l'ecran (icone « Supprimer », confirmee dans l'icone). Defaut preexistant releve le 09/12 : la
     * gamme rattachee a des produits etait retiree, puis la base refusait a la validation (cle etrangere de t_famille)
     * : erreur 500 a l'ecran. La suppression est maintenant refusee avant la base, avec le nombre de produits.
     */
    public ResultatEnregistrement retirer(String id) {
        GammeProduit ligne = StringUtils.isBlank(id) ? null : getEntityManager().find(GammeProduit.class, id);
        if (ligne == null) {
            return ResultatEnregistrement.refus("Gamme introuvable : elle a peut-être déjà été supprimée.");
        }
        long produits = getEntityManager()
                .createQuery("SELECT COUNT(o) FROM TFamille o WHERE o.gamme.id = :id", Long.class)
                .setParameter("id", id).getSingleResult();
        if (produits > 0) {
            return ResultatEnregistrement.refus("Suppression impossible : la gamme « " + ligne.getLibelle()
                    + " » est rattachée à " + produits + (produits > 1 ? " produits." : " produit."));
        }
        getEntityManager().remove(ligne);
        return ResultatEnregistrement.succes(ligne);
    }

    /** ancien point d'entree : 1 si la ligne est supprimee, 0 si elle est refusee ou introuvable */
    @Override
    public int deleteById(String id) {
        return retirer(id).isSucces() ? 1 : 0;
    }
}
